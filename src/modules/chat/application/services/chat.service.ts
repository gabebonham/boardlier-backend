import { Inject, Injectable } from '@nestjs/common';
import type { PageQuery } from '../../../../shared/domain/pagination.js';
import { KeyedQueue } from '../../../../shared/utils/keyed-queue.js';
import {
  InvalidTargetError,
  MatchFinishedError,
  MatchesService,
  NotInMatchError,
  PlayerOutError,
  PrivateOffError,
} from '../../../matches/index.js';
import type { MatchChatContext } from '../../../matches/index.js';
import { ChatReadMarker } from '../../domain/entities/chat-read-marker.js';
import { ChatOffError } from '../../domain/errors/chat.errors.js';
import { CHAT_MESSAGE_REPOSITORY } from '../../domain/repositories/chat-message.repository.js';
import type {
  ChatMessageRepository,
  ChatReader,
} from '../../domain/repositories/chat-message.repository.js';
import { CHAT_READ_MARKER_REPOSITORY } from '../../domain/repositories/chat-read-marker.repository.js';
import type { ChatReadMarkerRepository } from '../../domain/repositories/chat-read-marker.repository.js';
import type {
  ChatHistoryInput,
  ChatHistoryOutput,
  MarkChatAsReadInput,
  SendChatMessageInput,
} from '../dtos/chat.dto.js';
import { toChatMessageOutput } from '../mappers/chat-message.mapper.js';
import { CHAT_NOTIFIER } from '../ports/chat-notifier.js';
import type { ChatNotifier } from '../ports/chat-notifier.js';
import { ChatThrottle } from './chat-throttle.js';

const DEFAULT_LIMIT = 20;
const MESSAGES_ON_JOIN = 50;

@Injectable()
export class ChatService {
  /** Própria do chat: conversa intensa não atrasa as jogadas (RT-010). */
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly matches: MatchesService,
    private readonly throttle: ChatThrottle,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messages: ChatMessageRepository,
    @Inject(CHAT_READ_MARKER_REPOSITORY)
    private readonly markers: ChatReadMarkerRepository,
    @Inject(CHAT_NOTIFIER) private readonly notifier: ChatNotifier,
  ) {}

  async sendChatMessage(
    { cid, targetSeatNumber = null, text }: SendChatMessageInput,
    seat: ChatReader | null,
  ): Promise<{ number: number }> {
    if (!seat) throw new NotInMatchError();
    // Em fila, para os números serem enviados na ordem em que foram gravados.
    return this.queue.run(seat.matchId, async () => {
      const done = await this.messages.findChatMessageByCid(seat, cid);
      if (done) return { number: done.number };

      const context = await this.matches.getMatchChatContext(seat.matchId);
      this.assertCanSend(context, seat, targetSeatNumber);
      this.throttle.register(seat, Date.now());

      const message = await this.messages.addChatMessage({
        ...seat,
        targetSeatNumber,
        cid,
        text,
        createdAt: new Date(),
      });
      this.notifier.sendMessage(seat.matchId, toChatMessageOutput(message));
      await this.advanceMarker(seat, message.number);
      return { number: message.number };
    });
  }

  async getAllChatMessages(
    { afterNumber, beforeNumber, page, limit }: ChatHistoryInput,
    seat: ChatReader | null,
  ): Promise<ChatHistoryOutput> {
    const reader = await this.assertCanRead(seat);
    const query = this.toPageQuery(page ?? 1, limit ?? DEFAULT_LIMIT);
    const { items, total } = await this.messages.findAllChatMessages(query, {
      ...reader,
      afterNumber,
      beforeNumber,
    });
    return {
      items: items.map(toChatMessageOutput),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async markChatAsRead(
    { lastReadNumber }: MarkChatAsReadInput,
    seat: ChatReader | null,
  ): Promise<void> {
    const reader = await this.assertCanRead(seat);
    await this.queue.run(reader.matchId, async () => {
      // Não marca como lida uma mensagem que ainda não existe.
      const last = await this.messages.findLastNumber(reader);
      await this.advanceMarker(reader, Math.min(lastReadNumber, last));
    });
  }

  /** Quem entra na partida recebe as últimas mensagens e as não lidas. */
  async sendChatState(reader: ChatReader): Promise<void> {
    const context = await this.matches.getMatchChatContext(reader.matchId);
    if (!context.hasAuxiliaryChat) return;
    await this.queue.run(reader.matchId, async () => {
      const marker = await this.markers.findChatReadMarker(
        reader.matchId,
        reader.seatNumber,
      );
      const [{ items }, unreadCount] = await Promise.all([
        this.messages.findAllChatMessages(
          this.toPageQuery(1, MESSAGES_ON_JOIN),
          reader,
        ),
        this.messages.countUnread(reader, marker?.lastReadNumber ?? 0),
      ]);
      this.notifier.sendState(reader, {
        messages: items.map(toChatMessageOutput),
        unreadCount,
      });
    });
  }

  /** As mensagens são apagadas junto com a sala. */
  async deleteChatByMatch(matchId: string): Promise<void> {
    await this.queue.run(matchId, async () => {
      await this.messages.deleteChatMessagesByMatch(matchId);
      await this.markers.deleteChatReadMarkersByMatch(matchId);
    });
  }

  private assertCanSend(
    context: MatchChatContext,
    { seatNumber }: ChatReader,
    target: number | null,
  ): void {
    if (!context.hasAuxiliaryChat) throw new ChatOffError();
    if (context.isFinished) throw new MatchFinishedError();
    if (!context.activeSeatNumbers.includes(seatNumber)) {
      throw new PlayerOutError();
    }
    if (target === null) return;
    if (!context.allowsPrivateMessages) throw new PrivateOffError();
    if (target === seatNumber || !context.activeSeatNumbers.includes(target)) {
      throw new InvalidTargetError();
    }
  }

  private async assertCanRead(seat: ChatReader | null): Promise<ChatReader> {
    if (!seat) throw new NotInMatchError();
    const context = await this.matches.getMatchChatContext(seat.matchId);
    if (!context.hasAuxiliaryChat) throw new ChatOffError();
    return seat;
  }

  private async advanceMarker(
    { matchId, seatNumber }: ChatReader,
    number: number,
  ): Promise<void> {
    const marker =
      (await this.markers.findChatReadMarker(matchId, seatNumber)) ??
      ChatReadMarker.create(matchId, seatNumber);
    if (number <= marker.lastReadNumber) return;
    marker.advanceTo(number);
    await this.markers.saveChatReadMarker(marker);
  }

  private toPageQuery(page: number, limit: number): PageQuery {
    return { page, limit, skip: (page - 1) * limit };
  }
}
