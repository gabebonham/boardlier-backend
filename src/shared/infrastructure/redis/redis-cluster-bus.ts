import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { ClusterBus } from '../../application/cluster-bus.js';
import { RedisService } from './redis.service.js';

const CHANNEL = 'boardlier:cluster';

interface Envelope {
  readonly from: string;
  readonly topic: string;
  readonly payload: object;
}

/** Sem `REDIS_URL`, há uma instância só, e não há a quem avisar. */
@Injectable()
export class RedisClusterBus implements ClusterBus {
  private readonly id = randomUUID();
  private readonly listeners = new Map<string, ((payload: object) => void)[]>();

  constructor(private readonly redis: RedisService) {}

  async publish(topic: string, payload: object): Promise<void> {
    if (!this.redis.isConfigured) return;
    const envelope: Envelope = { from: this.id, topic, payload };
    try {
      await this.redis.run((client) =>
        client.publish(CHANNEL, JSON.stringify(envelope)),
      );
    } catch {
      // O RedisService já registrou a queda, e o batimento recupera as telas.
    }
  }

  subscribe<T extends object>(
    topic: string,
    listener: (payload: T) => void,
  ): void {
    if (!this.redis.isConfigured) return;
    if (this.listeners.size === 0) this.listen();
    this.listeners.set(topic, [
      ...(this.listeners.get(topic) ?? []),
      listener as (payload: object) => void,
    ]);
  }

  private listen(): void {
    const subscriber = this.redis.getSubscriber();
    subscriber.on('message', (_channel: string, message: string) => {
      const { from, topic, payload } = JSON.parse(message) as Envelope;
      if (from === this.id) return;
      for (const listener of this.listeners.get(topic) ?? []) listener(payload);
    });
    subscriber.subscribe(CHANNEL).catch(() => undefined);
  }
}
