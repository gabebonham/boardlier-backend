import { Injectable } from '@nestjs/common';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import { ChatReadMarker } from '../../domain/entities/chat-read-marker.js';
import type { ChatReadMarkerRepository } from '../../domain/repositories/chat-read-marker.repository.js';

@Injectable()
export class PrismaChatReadMarkerRepository implements ChatReadMarkerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findChatReadMarker(
    matchId: string,
    seatNumber: number,
  ): Promise<ChatReadMarker | null> {
    const row = await this.prisma.db().chatReadMarker.findUnique({
      where: { matchId_seatNumber: { matchId, seatNumber } },
    });
    if (!row) return null;
    const { id, ...props } = row;
    return ChatReadMarker.restore(props, new UniqueEntityId(id));
  }

  async saveChatReadMarker(marker: ChatReadMarker): Promise<void> {
    const { matchId, seatNumber, lastReadNumber } = marker;
    await this.prisma.db().chatReadMarker.upsert({
      where: { matchId_seatNumber: { matchId, seatNumber } },
      create: { id: marker.id.value, matchId, seatNumber, lastReadNumber },
      update: { lastReadNumber },
    });
  }

  async deleteChatReadMarkersByMatch(matchId: string): Promise<void> {
    await this.prisma.db().chatReadMarker.deleteMany({ where: { matchId } });
  }
}
