import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLUSTER_BUS } from '../../../../shared/application/cluster-bus.js';
import type { ClusterBus } from '../../../../shared/application/cluster-bus.js';
import { EXCLUSIVE_RUNNER } from '../../../../shared/application/exclusive-runner.js';
import type {
  AfterCommit,
  ExclusiveRunner,
} from '../../../../shared/application/exclusive-runner.js';
import type { PageQuery } from '../../../../shared/domain/pagination.js';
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
import { ChatOffError, TooFastError } from '../../domain/errors/chat.errors.js';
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

const DEFAULT_LIMIT = 20;
const MESSAGES_ON_JOIN = 50;

/** BR-027: até 5 mensagens a cada 5 segundos por jogador. */
const MAX_RECENT_MESSAGES = 5;
const RECENT_MS = 5_000;

const MESSAGE_SENT = 'chat.message';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly matches: MatchesService,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messages: ChatMessageRepository,
    @Inject(CHAT_READ_MARKER_REPOSITORY)
    private readonly markers: ChatReadMarkerRepository,
    @Inject(CHAT_NOTIFIER) private readonly notifier: ChatNotifier,
    @Inject(EXCLUSIVE_RUNNER) private readonly runner: ExclusiveRunner,
    @Inject(CLUSTER_BUS) private readonly bus: ClusterBus,
  ) {
    bus.subscribe<{ number: number }>(MESSAGE_SENT, ({ number }) => {
      this.deliver(number).catch((error: unknown) =>
        this.logger.error(error instanceof Error ? error.stack : error),
      );
    });
  }

  async sendChatMessage(
    { cid, targetSeatNumber = null, text }: SendChatMessageInput,
    seat: ChatReader | null,
  ): Promise<{ number: number }> {
    if (!seat) throw new NotInMatchError();
    const context = await this.matches.getMatchChatContext(seat.matchId);
    return this.runInChat(seat.matchId, async (afterCommit) => {
      const done = await this.messages.findChatMessageByCid(seat, cid);
      if (done) return { number: done.number };

      const now = new Date();
      this.assertCanSend(context, seat, targetSeatNumber);
      await this.assertNotTooFast(seat, now);

      const message = await this.messages.addChatMessage({
        ...seat,
        targetSeatNumber,
        cid,
        text,
        createdAt: now,
      });
      await this.advanceMarker(seat, message.number);
      afterCommit(async () => {
        this.notifier.sendMessage(seat.matchId, toChatMessageOutput(message));
        // Só o número: o texto pode ser privado e não passa pelo Redis.
        await this.bus.publish(MESSAGE_SENT, { number: message.number });
      });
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
    await this.runInChat(reader.matchId, async () => {
      // Não marca como lida uma mensagem que ainda não existe.
      const last = await this.messages.findLastNumber(reader);
      await this.advanceMarker(reader, Math.min(lastReadNumber, last));
    });
  }

  /** Quem entra na partida recebe as últimas mensagens e as não lidas. */
  async sendChatState(reader: ChatReader): Promise<void> {
    const context = await this.matches.getMatchChatContext(reader.matchId);
    if (!context.hasAuxiliaryChat) return;
    await this.runInChat(reader.matchId, async (afterCommit) => {
      const marker = await this.markers.findChatReadMarker(
        reader.matchId,
        reader.seatNumber,
      );
      const { items } = await this.messages.findAllChatMessages(
        this.toPageQuery(1, MESSAGES_ON_JOIN),
        reader,
      );
      const unreadCount = await this.messages.countUnread(
        reader,
        marker?.lastReadNumber ?? 0,
      );
      const messages = items.map(toChatMessageOutput);
      afterCommit(() =>
        this.notifier.sendState(reader, { messages, unreadCount }),
      );
    });
  }

  /** As mensagens são apagadas junto com a sala. */
  async deleteChatByMatch(matchId: string): Promise<void> {
    await this.runInChat(matchId, async () => {
      await this.messages.deleteChatMessagesByMatch(matchId);
      await this.markers.deleteChatReadMarkersByMatch(matchId);
    });
  }

  /** Mensagem gravada por outra instância. */
  private async deliver(number: number): Promise<void> {
    const message = await this.messages.findChatMessageByNumber(number);
    if (!message) return;
    this.notifier.sendMessage(message.matchId, toChatMessageOutput(message));
  }

  /**
   * Trava própria do chat: conversa intensa não atrasa as jogadas (RT-010), e
   * os números são confirmados em ordem, sem furo para quem pede `afterNumber`.
   */
  private runInChat<T>(
    matchId: string,
    task: (afterCommit: AfterCommit) => Promise<T>,
  ): Promise<T> {
    return this.runner.runExclusive(`chat:${matchId}`, task);
  }

  private async assertNotTooFast(author: ChatReader, now: Date): Promise<void> {
    const since = new Date(now.getTime() - RECENT_MS);
    const recent = await this.messages.countSentSince(author, since);
    if (recent >= MAX_RECENT_MESSAGES) throw new TooFastError();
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
