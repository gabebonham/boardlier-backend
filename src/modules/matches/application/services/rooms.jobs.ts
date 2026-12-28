import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { RoomsService } from './rooms.service.js';

const HOST_CHECK_MS = 5_000;
const EXPIRATION_CHECK_MS = 60 * 60 * 1000;

/** Agenda dos `jobs` do contrato. Sem Redis nem BullMQ (NF-005). */
@Injectable()
export class RoomsJobs {
  private readonly logger = new Logger(RoomsJobs.name);
  private readonly running = new Set<string>();

  constructor(private readonly rooms: RoomsService) {}

  @Interval(HOST_CHECK_MS)
  transferAbsentHost(): Promise<void> {
    return this.runOnce('transferAbsentHost', () =>
      this.rooms.transferAbsentHost(new Date()),
    );
  }

  @Interval(EXPIRATION_CHECK_MS)
  expireIdleRooms(): Promise<void> {
    return this.runOnce('expireIdleRooms', () =>
      this.rooms.expireIdleRooms(new Date()),
    );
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
