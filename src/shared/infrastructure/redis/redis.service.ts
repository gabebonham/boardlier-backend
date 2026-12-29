import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis, type RedisOptions } from 'ioredis';

/** Prazos em ms. Sem Redis, o jogo continua: a espera precisa ser curta. */
const CONNECT_WITHIN = 2_000;
const ANSWER_WITHIN = 500;

const COMMON: RedisOptions = {
  lazyConnect: true,
  connectTimeout: CONNECT_WITHIN,
  retryStrategy: (attempt) => Math.min(attempt * 200, 3_000),
};

export class RedisUnavailableError extends Error {
  constructor() {
    super('O Redis não está disponível');
    this.name = RedisUnavailableError.name;
  }
}

/**
 * Só conecta no primeiro uso. Com o Redis fora do ar, ou sem `REDIS_URL`, `run`
 * falha depressa, e quem chama decide como seguir. A conexão volta sozinha.
 */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  private readonly url: string | undefined;
  private readonly clients: Redis[] = [];
  private commands: { client: Redis; ready: Promise<void> } | null = null;
  private subscriber: Redis | null = null;

  constructor(config: ConfigService) {
    this.url = config.get<string>('REDIS_URL') || undefined;
  }

  get isConfigured(): boolean {
    return this.url !== undefined;
  }

  async run<T>(work: (client: Redis) => Promise<T>): Promise<T> {
    const { client, ready } = this.getCommands();
    await ready;
    if (client.status !== 'ready') throw new RedisUnavailableError();
    return work(client);
  }

  /** A inscrição espera a conexão e se refaz quando ela volta. */
  getSubscriber(): Redis {
    if (!this.subscriber) {
      this.subscriber = this.createClient({ maxRetriesPerRequest: null });
      this.subscriber.connect().catch(() => undefined);
    }
    return this.subscriber;
  }

  onApplicationShutdown(): void {
    for (const client of this.clients) client.disconnect();
  }

  private getCommands(): { client: Redis; ready: Promise<void> } {
    if (!this.commands) {
      const client = this.createClient({
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        commandTimeout: ANSWER_WITHIN,
      });
      const ready = client.connect().catch(() => undefined);
      this.commands = { client, ready };
    }
    return this.commands;
  }

  private createClient(options: RedisOptions): Redis {
    if (!this.url) throw new RedisUnavailableError();
    const client = new Redis(this.url, { ...COMMON, ...options });
    let isDown = false;
    // Um aviso por queda, sem o endereço, que pode levar a senha.
    client.on('error', (error: Error & { code?: string }) => {
      if (isDown) return;
      isDown = true;
      this.logger.warn(`Redis fora do ar (${error.code ?? error.name})`);
    });
    client.on('ready', () => {
      if (isDown) this.logger.log('Redis de volta');
      isDown = false;
    });
    this.clients.push(client);
    return client;
  }
}
