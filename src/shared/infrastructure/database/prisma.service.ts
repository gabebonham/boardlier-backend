import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';
import { PrismaClient, type Prisma } from '../../../generated/prisma/client.js';
import type { HealthCheck } from '../../application/health-check.js';
import { isOnVercel } from '../../utils/is-on-vercel.js';

/** Por instância. Na Vercel são várias, e a soma pesa no pooler. */
const MAX_CONNECTIONS = 10;
const MAX_CONNECTIONS_ON_VERCEL = 5;

/** `maxWait` é a espera por uma conexão. `timeout` inclui a espera pela trava. */
const TRANSACTION = { maxWait: 5_000, timeout: 15_000 };

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleDestroy, HealthCheck
{
  private readonly current = new AsyncLocalStorage<Prisma.TransactionClient>();

  constructor(config: ConfigService) {
    const pool = new pg.Pool({
      connectionString: config.getOrThrow<string>('DATABASE_URL'),
      max: isOnVercel() ? MAX_CONNECTIONS_ON_VERCEL : MAX_CONNECTIONS,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 5_000,
    });
    // Conexão ociosa derrubada pelo banco. Sem isto, o processo cairia.
    pool.on('error', () => undefined);
    // Fecha as conexões paradas antes de a função ser suspensa.
    if (isOnVercel()) attachDatabasePool(pool);
    super({
      // Sem isto, o erro do Prisma levaria mão e monte para o log (NF-004).
      errorFormat: 'minimal',
      adapter: new PrismaPg(pool, { disposeExternalPool: true }),
    });
  }

  /** A transação em andamento, se houver. Repositórios usam sempre este. */
  db(): Prisma.TransactionClient {
    return this.current.getStore() ?? this;
  }

  /** Entra na transação em andamento ou abre uma. */
  atomically<T>(
    work: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const current = this.current.getStore();
    if (current) return work(current);
    return this.$transaction(
      (tx) => this.current.run(tx, () => work(tx)),
      TRANSACTION,
    );
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
