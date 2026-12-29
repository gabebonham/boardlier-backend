import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import type { MatchEvent } from '../../domain/entities/match-state.js';
import { EVENTS_IN_MEMORY, type Match } from '../../domain/entities/match.js';
import type { Room } from '../../domain/entities/room.js';
import type {
  MatchRepository,
  MatchVersion,
} from '../../domain/repositories/match.repository.js';
import {
  toMatch,
  toMatchChanges,
  toMatchCreate,
  toMatchEvent,
  toMatchEventCreate,
} from './match.persistence-mapper.js';
import { toRoomChanges } from './room.persistence-mapper.js';

@Injectable()
export class PrismaMatchRepository implements MatchRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findMatchById(id: string): Promise<Match | null> {
    const row = await this.prisma.db().match.findUnique({
      where: { id },
      include: {
        events: { orderBy: { seq: 'desc' }, take: EVENTS_IN_MEMORY },
      },
    });
    return row && toMatch({ ...row, events: row.events.reverse() });
  }

  async findMatchVersion(id: string): Promise<MatchVersion | null> {
    const row = await this.prisma.db().match.findUnique({
      where: { id },
      select: {
        roomId: true,
        seq: true,
        room: { select: { hostSeatNumber: true } },
      },
    });
    return (
      row && {
        roomId: row.roomId,
        seq: row.seq,
        hostSeatNumber: row.room.hostSeatNumber,
      }
    );
  }

  async findMatchEventByCid(
    matchId: string,
    cid: string,
  ): Promise<MatchEvent | null> {
    const row = await this.prisma.db().matchEvent.findUnique({
      where: { matchId_cid: { matchId, cid } },
    });
    return row && toMatchEvent(row);
  }

  async addMatch(match: Match, room: Room): Promise<void> {
    await this.prisma.atomically(async (db) => {
      await db.match.create({ data: toMatchCreate(match) });
      await db.room.update({
        where: { id: room.id.value },
        data: toRoomChanges(room),
      });
    });
  }

  async updateMatch(id: string, match: Match, room: Room): Promise<void> {
    await this.prisma.atomically(async (tx) => {
      const { count } = await tx.match.updateMany({
        where: { id, seq: match.lastSavedSeq },
        data: toMatchChanges(match),
      });
      if (count !== 1) throw new Error('A partida mudou durante a gravação');
      await tx.matchEvent.createMany({
        data: match.unsavedEvents.map((event) => toMatchEventCreate(id, event)),
      });
      await tx.room.update({
        where: { id: room.id.value },
        data: { expiresAt: room.expiresAt },
      });
    });
  }
}
