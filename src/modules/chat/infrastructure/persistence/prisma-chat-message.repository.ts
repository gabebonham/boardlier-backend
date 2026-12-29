import { Injectable } from '@nestjs/common';
import type {
  ChatMessage as ChatMessageRow,
  Prisma,
} from '../../../../generated/prisma/client.js';
import type {
  PageQuery,
  PageResult,
} from '../../../../shared/domain/pagination.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import {
  ChatMessage,
  type NewChatMessage,
} from '../../domain/entities/chat-message.js';
import type {
  ChatMessageFilter,
  ChatMessageRepository,
  ChatReader,
} from '../../domain/repositories/chat-message.repository.js';

const toChatMessage = ({ id, ...props }: ChatMessageRow): ChatMessage =>
  ChatMessage.restore(props, new UniqueEntityId(id));

const visibleTo = ({ matchId, seatNumber }: ChatReader) => ({
  matchId,
  OR: [
    { targetSeatNumber: null },
    { targetSeatNumber: seatNumber },
    { seatNumber },
  ],
});

@Injectable()
export class PrismaChatMessageRepository implements ChatMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAllChatMessages(
    { skip, limit }: PageQuery,
    { afterNumber, beforeNumber, ...reader }: ChatMessageFilter,
  ): Promise<PageResult<ChatMessage>> {
    const isForward = typeof afterNumber === 'number';
    const where: Prisma.ChatMessageWhereInput = {
      ...visibleTo(reader),
      number: { gt: afterNumber ?? undefined, lt: beforeNumber ?? undefined },
    };
    const [rows, total] = await this.prisma.atomically(async (db) => [
      await db.chatMessage.findMany({
        where,
        orderBy: { number: isForward ? 'asc' : 'desc' },
        skip,
        take: limit,
      }),
      await db.chatMessage.count({ where }),
    ]);
    if (!isForward) rows.reverse();
    return { items: rows.map(toChatMessage), total };
  }

  async findChatMessageByCid(
    { matchId, seatNumber }: ChatReader,
    cid: string,
  ): Promise<ChatMessage | null> {
    const row = await this.prisma.db().chatMessage.findUnique({
      where: { matchId_seatNumber_cid: { matchId, seatNumber, cid } },
    });
    return row && toChatMessage(row);
  }

  async findChatMessageByNumber(number: number): Promise<ChatMessage | null> {
    const row = await this.prisma.db().chatMessage.findUnique({
      where: { number },
    });
    return row && toChatMessage(row);
  }

  countSentSince(
    { matchId, seatNumber }: ChatReader,
    since: Date,
  ): Promise<number> {
    return this.prisma.db().chatMessage.count({
      where: { matchId, seatNumber, createdAt: { gt: since } },
    });
  }

  async findLastNumber(reader: ChatReader): Promise<number> {
    const { _max } = await this.prisma.db().chatMessage.aggregate({
      where: visibleTo(reader),
      _max: { number: true },
    });
    return _max.number ?? 0;
  }

  countUnread(reader: ChatReader, lastReadNumber: number): Promise<number> {
    return this.prisma.db().chatMessage.count({
      where: {
        ...visibleTo(reader),
        number: { gt: lastReadNumber },
        NOT: { seatNumber: reader.seatNumber },
      },
    });
  }

  async addChatMessage(message: NewChatMessage): Promise<ChatMessage> {
    const id = new UniqueEntityId().value;
    return toChatMessage(
      await this.prisma.db().chatMessage.create({ data: { ...message, id } }),
    );
  }

  async deleteChatMessagesByMatch(matchId: string): Promise<void> {
    await this.prisma.db().chatMessage.deleteMany({ where: { matchId } });
  }
}
