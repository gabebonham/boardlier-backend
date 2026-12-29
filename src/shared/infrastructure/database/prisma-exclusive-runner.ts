import { Injectable } from '@nestjs/common';
import type {
  AfterCommit,
  ExclusiveRunner,
} from '../../application/exclusive-runner.js';
import { KeyedQueue } from '../../utils/keyed-queue.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaExclusiveRunner implements ExclusiveRunner {
  /** Quem espera nesta instância não ocupa uma conexão do banco. */
  private readonly queue = new KeyedQueue();

  constructor(private readonly prisma: PrismaService) {}

  runExclusive<T>(
    key: string,
    task: (afterCommit: AfterCommit) => Promise<T>,
  ): Promise<T> {
    return this.queue.run(key, async () => {
      const pending: (() => void | Promise<void>)[] = [];
      const result = await this.prisma.atomically(async (db) => {
        // Dura só a transação: funciona com pooler em modo transação.
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
        return task((work) => pending.push(work));
      });
      for (const work of pending) await work();
      return result;
    });
  }
}
