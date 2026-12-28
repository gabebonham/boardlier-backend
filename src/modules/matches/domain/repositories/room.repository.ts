import type { Room } from '../entities/room.js';

export const ROOM_REPOSITORY = Symbol('ROOM_REPOSITORY');

export interface RoomRepository {
  findRoomById(id: string): Promise<Room | null>;
  findRoomByCode(code: string): Promise<Room | null>;
  /** As mais antigas primeiro. */
  findExpiredRooms(now: Date, limit: number): Promise<readonly Room[]>;
  /** Devolve `false` se o código já está em uso. */
  addRoom(room: Room): Promise<boolean>;
  updateRoom(id: string, room: Room): Promise<void>;
  /** Apaga também assentos, partida e jogadas. */
  deleteRoom(id: string): Promise<void>;
}
