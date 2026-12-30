import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import type { RoomImage } from '../../domain/entities/room-image.js';
import type { RoomImageRepository } from '../../domain/repositories/room-image.repository.js';

const select = { key: true, type: true, sizeBytes: true } as const;

@Injectable()
export class PrismaRoomImageRepository implements RoomImageRepository {
  constructor(private readonly prisma: PrismaService) {}

  findRoomImages(roomId: string): Promise<readonly RoomImage[]> {
    return this.prisma.db().roomImage.findMany({ where: { roomId }, select });
  }

  findRoomImage(roomId: string, key: string): Promise<RoomImage | null> {
    return this.prisma.db().roomImage.findUnique({
      where: { roomId_key: { roomId, key } },
      select,
    });
  }

  async findFinishedRoomIdsWithImages(
    limit: number,
  ): Promise<readonly string[]> {
    const rows = await this.prisma.db().room.findMany({
      where: { match: { status: 'FINISHED' }, images: { some: {} } },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async saveRoomImage(
    roomId: string,
    { key, type, sizeBytes }: RoomImage,
  ): Promise<void> {
    await this.prisma.db().roomImage.upsert({
      where: { roomId_key: { roomId, key } },
      create: { roomId, key, type, sizeBytes },
      update: { type, sizeBytes },
    });
  }

  async deleteRoomImages(roomId: string): Promise<void> {
    await this.prisma.db().roomImage.deleteMany({ where: { roomId } });
  }
}
