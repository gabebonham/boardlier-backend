import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { isOnVercel } from '../../../../shared/utils/is-on-vercel.js';
import { MatchesService } from './matches.service.js';
import { RoomImagesService } from './room-images.service.js';
import { RoomsService } from './rooms.service.js';

const HEARTBEAT_MS = 10_000;
const EXPIRATION_CHECK_MS = 60 * 60 * 1000;

/**
 * Agenda dos `jobs` do contrato. O batimento roda em toda instância com alguém
 * conectado. Na Vercel, quem apaga as salas é o cron de `vercel.json`.
 */
@Injectable()
export class RoomsJobs {
  private readonly logger = new Logger(RoomsJobs.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly rooms: RoomsService,
    private readonly matches: MatchesService,
    private readonly images: RoomImagesService,
  ) {}

  @Interval(HEARTBEAT_MS)
  heartbeat(): Promise<void> {
    return this.runOnce('heartbeat', async () => {
      const now = new Date();
      await this.matches.syncLocalMatches(now);
      await this.rooms.transferAbsentHost(now);
    });
  }

  @Interval(EXPIRATION_CHECK_MS)
  async expireIdleRooms(): Promise<void> {
    if (isOnVercel()) return;
    await this.runOnce('expireIdleRooms', async () => {
      await this.images.deleteLeftoverImages();
      await this.rooms.expireIdleRooms(new Date());
    });
  }

  private async runOnce(name: string, job: () => Promise<void>): Promise<void> {
    if (this.running.has(name)) return;
    this.running.add(name);
    try {
      await job();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.stack : error);
    } finally {
      this.running.delete(name);
    }
  }
}
