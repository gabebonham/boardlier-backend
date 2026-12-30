import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../../shared/application/authenticated-user.js';
import { EXCLUSIVE_RUNNER } from '../../../../shared/application/exclusive-runner.js';
import type { ExclusiveRunner } from '../../../../shared/application/exclusive-runner.js';
import { gameImageKeys } from '../../domain/entities/game-definition.js';
import {
  assertImagesFit,
  createRoomImage,
} from '../../domain/entities/room-image.js';
import type { Room } from '../../domain/entities/room.js';
import { NotInMatchError } from '../../domain/errors/match.errors.js';
import { ImageNotFoundError } from '../../domain/errors/room.errors.js';
import { ROOM_IMAGE_REPOSITORY } from '../../domain/repositories/room-image.repository.js';
import type { RoomImageRepository } from '../../domain/repositories/room-image.repository.js';
import { ROOM_REPOSITORY } from '../../domain/repositories/room.repository.js';
import type { RoomRepository } from '../../domain/repositories/room.repository.js';
import type { RoomImageOutput } from '../dtos/room.dto.js';
import { IMAGE_STORAGE } from '../ports/image-storage.js';
import type { ImageStorage } from '../ports/image-storage.js';

const CLEANUP_BATCH = 50;

const pathOf = (roomId: string, key: string): string =>
  `rooms/${roomId}/${key}`;

/** Imagens do jogo da sala: ficam guardadas só até a partida acabar. */
@Injectable()
export class RoomImagesService {
  private readonly logger = new Logger(RoomImagesService.name);

  constructor(
    @Inject(ROOM_REPOSITORY) private readonly rooms: RoomRepository,
    @Inject(ROOM_IMAGE_REPOSITORY)
    private readonly images: RoomImageRepository,
    @Inject(IMAGE_STORAGE) private readonly storage: ImageStorage,
    @Inject(EXCLUSIVE_RUNNER) private readonly runner: ExclusiveRunner,
  ) {}

  async uploadRoomImage(
    code: string,
    key: string,
    content: Uint8Array,
    user: AuthenticatedUser,
  ): Promise<void> {
    const room = await this.findRoomOf(code, user);
    room.assertCanAddImage(user.id, key);
    const image = createRoomImage(key, content);
    const roomId = room.id.value;
    assertImagesFit(await this.images.findRoomImages(roomId), image);

    // Fora da trava: o envio pode demorar. Se a conferência final recusar, o
    // arquivo sai com os outros na limpeza, que usa as chaves do jogo.
    await this.storage.save(pathOf(roomId, key), content, image.type);
    await this.runner.runExclusive(`room:${roomId}`, async () => {
      const current = await this.findRoomOf(code, user);
      current.assertCanAddImage(user.id, key);
      assertImagesFit(await this.images.findRoomImages(roomId), image);
      await this.images.saveRoomImage(roomId, image);
    });
  }

  async downloadRoomImage(
    code: string,
    key: string,
    user: AuthenticatedUser,
  ): Promise<RoomImageOutput> {
    const room = await this.findRoomOf(code, user);
    const image = await this.images.findRoomImage(room.id.value, key);
    const content =
      image && (await this.storage.read(pathOf(room.id.value, key)));
    if (!content) throw new ImageNotFoundError();
    return { type: image.type, content };
  }

  /** Chaves das imagens do jogo que ainda não chegaram. */
  async missingImageKeys(room: Room): Promise<string[]> {
    const keys = gameImageKeys(room.game);
    if (keys.length === 0) return [];
    const images = await this.images.findRoomImages(room.id.value);
    const uploaded = new Set(images.map(({ key }) => key));
    return keys.filter((key) => !uploaded.has(key));
  }

  /** Apaga os arquivos primeiro: se falhar, a lista fica para tentar de novo. */
  async deleteRoomImages(room: Room): Promise<void> {
    const keys = gameImageKeys(room.game);
    if (keys.length === 0) return;
    await this.storage.remove(keys.map((key) => pathOf(room.id.value, key)));
    await this.images.deleteRoomImages(room.id.value);
  }

  /** Fim da partida. A falha não atrapalha a jogada: o job tenta de novo. */
  async tryDeleteRoomImages(room: Room): Promise<void> {
    try {
      await this.deleteRoomImages(room);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.stack : error);
    }
  }

  /** Job: imagens de partidas encerradas que não foram apagadas na hora. */
  async deleteLeftoverImages(): Promise<void> {
    const ids = await this.images.findFinishedRoomIdsWithImages(CLEANUP_BATCH);
    for (const id of ids) {
      const room = await this.rooms.findRoomById(id);
      if (room) await this.tryDeleteRoomImages(room);
    }
  }

  /**
   * Sala que não existe e sala de outras pessoas dão a mesma resposta: esta
   * rota não serve para descobrir códigos (NF-001).
   */
  private async findRoomOf(
    code: string,
    user: AuthenticatedUser,
  ): Promise<Room> {
    const room = await this.rooms.findRoomByCode(code.toUpperCase());
    if (!room?.seatOf(user.id)) throw new NotInMatchError();
    return room;
  }
}
