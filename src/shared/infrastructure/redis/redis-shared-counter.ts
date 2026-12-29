import { Injectable } from '@nestjs/common';
import type { SharedCounter } from '../../application/shared-counter.js';
import { WindowCounter } from '../../utils/window-counter.js';
import { RedisService } from './redis.service.js';

const PREFIX = 'boardlier:rate:';

const ADD = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
  return count`;

/** Sem Redis, ou com ele fora do ar, cada instância conta na própria memória. */
@Injectable()
export class RedisSharedCounter implements SharedCounter {
  private readonly local = new WindowCounter();

  constructor(private readonly redis: RedisService) {}

  async add(key: string, windowMs: number): Promise<number> {
    try {
      return (await this.redis.run((client) =>
        client.eval(ADD, 1, PREFIX + key, windowMs),
      )) as number;
    } catch {
      return this.local.add(key, windowMs);
    }
  }

  async count(key: string): Promise<number> {
    try {
      const value = await this.redis.run((client) => client.get(PREFIX + key));
      return Number(value ?? 0);
    } catch {
      return this.local.count(key);
    }
  }
}
