import type { RoomImage } from '../entities/room-image.js';

export const ROOM_IMAGE_REPOSITORY = Symbol('ROOM_IMAGE_REPOSITORY');

export interface RoomImageRepository {
  findRoomImages(roomId: string): Promise<readonly RoomImage[]>;
  findRoomImage(roomId: string, key: string): Promise<RoomImage | null>;
  /** Salas com partida encerrada cujas imagens ainda não foram apagadas. */
  findFinishedRoomIdsWithImages(limit: number): Promise<readonly string[]>;
  saveRoomImage(roomId: string, image: RoomImage): Promise<void>;
  deleteRoomImages(roomId: string): Promise<void>;
}
