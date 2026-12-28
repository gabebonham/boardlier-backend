import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import type {
  Prisma,
  Room as RoomRow,
  Seat as SeatRow,
} from '../../../../generated/prisma/client.js';
import type { GameDefinition } from '../../domain/entities/game-definition.js';
import { Room } from '../../domain/entities/room.js';

export const toRoom = (row: RoomRow & { seats: SeatRow[] }): Room =>
  Room.restore(
    {
      code: row.code,
      status: row.status,
      hostSeatNumber: row.hostSeatNumber,
      isFirstPlayerRandom: row.isFirstPlayerRandom,
      game: row.game as unknown as GameDefinition,
      seats: row.seats.map(({ number, guestId, name }) => ({
        number,
        guestId,
        name,
      })),
      matchId: row.matchId,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
    },
    new UniqueEntityId(row.id),
  );

export const toRoomCreate = (room: Room): Prisma.RoomCreateInput => ({
  id: room.id.value,
  code: room.code,
  isFirstPlayerRandom: room.isFirstPlayerRandom,
  game: room.game as unknown as Prisma.InputJsonValue,
  createdAt: room.createdAt,
  ...toRoomChanges(room),
  seats: { create: room.seats.map((seat) => ({ ...seat })) },
});

/** A cópia do jogo não muda, então não é regravada. */
export const toRoomChanges = (room: Room) => ({
  status: room.status,
  hostSeatNumber: room.hostSeatNumber,
  matchId: room.matchId,
  expiresAt: room.expiresAt,
});
