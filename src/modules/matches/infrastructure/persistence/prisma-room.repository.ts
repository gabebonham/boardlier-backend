import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import type { Room } from '../../domain/entities/room.js';
import type { RoomRepository } from '../../domain/repositories/room.repository.js';
import {
  toRoom,
  toRoomChanges,
  toRoomCreate,
} from './room.persistence-mapper.js';

const include = { seats: { orderBy: { number: 'asc' } } } as const;

@Injectable()
export class PrismaRoomRepository implements RoomRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findRoomById(id: string): Promise<Room | null> {
    const row = await this.prisma.db().room.findUnique({
      where: { id },
      include,
    });
    return row && toRoom(row);
  }

  async findRoomByCode(code: string): Promise<Room | null> {
    const row = await this.prisma.db().room.findUnique({
      where: { code },
      include,
    });
    return row && toRoom(row);
  }

  async findExpiredRooms(now: Date, limit: number): Promise<readonly Room[]> {
    const rows = await this.prisma.db().room.findMany({
      where: { expiresAt: { lte: now } },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: limit,
      include,
    });
    return rows.map(toRoom);
  }

  async addRoom(room: Room): Promise<boolean> {
    try {
      await this.prisma.db().room.create({ data: toRoomCreate(room) });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }

  async updateRoom(id: string, room: Room): Promise<void> {
    await this.prisma.atomically(async (db) => {
      await db.room.update({ where: { id }, data: toRoomChanges(room) });
      await db.seat.deleteMany({
        where: {
          roomId: id,
          guestId: { notIn: room.seats.map((seat) => seat.guestId) },
        },
      });
      await db.seat.createMany({
        data: room.seats.map((seat) => ({ ...seat, roomId: id })),
        skipDuplicates: true,
      });
    });
  }

  async deleteRoom(id: string): Promise<void> {
    await this.prisma.db().room.deleteMany({ where: { id } });
  }
}
