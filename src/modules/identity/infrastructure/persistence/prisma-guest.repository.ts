import { Injectable } from '@nestjs/common';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import { PrismaService } from '../../../../shared/infrastructure/database/prisma.service.js';
import { Guest } from '../../domain/entities/guest.js';
import type { GuestRepository } from '../../domain/repositories/guest.repository.js';

@Injectable()
export class PrismaGuestRepository implements GuestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findGuestById(id: string): Promise<Guest | null> {
    const row = await this.prisma.db().guest.findUnique({ where: { id } });
    return (
      row &&
      Guest.restore(
        { name: row.name, createdAt: row.createdAt },
        new UniqueEntityId(row.id),
      )
    );
  }

  async addGuest(guest: Guest): Promise<void> {
    await this.prisma.db().guest.create({
      data: {
        id: guest.id.value,
        name: guest.name,
        createdAt: guest.createdAt,
      },
    });
  }
}
