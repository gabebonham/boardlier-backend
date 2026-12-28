import { Injectable, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DomainError } from '../../domain/domain-error.js';
import { RateLimiter } from './rate-limiter.js';
import type { RealtimeSocket } from './realtime-server.js';

export type Ack<T extends object = object> =
  ({ ok: true } & T) | { ok: false; code: string };

const EVENTS_PER_SECOND = 20;
const EVENTS_BURST = 40;

/**
 * Valida o pedido, limita a frequência e transforma o resultado na confirmação
 * do contrato: `{ ok: true, ... }` ou `{ ok: false, code }`.
 */
@Injectable()
export class WsHandler {
  private readonly logger = new Logger(WsHandler.name);
  private readonly limiters = new WeakMap<RealtimeSocket, RateLimiter>();

  async handle<I extends object, O extends object>(
    socket: RealtimeSocket,
    schema: new () => I,
    body: unknown,
    work: (input: I) => Promise<O>,
  ): Promise<Ack<O>> {
    if (!this.limiterOf(socket).take()) return { ok: false, code: 'TooFast' };
    const input = await this.parse(schema, body);
    if (!input) return { ok: false, code: 'InvalidPayload' };

    try {
      return { ok: true, ...(await work(input)) };
    } catch (error) {
      if (error instanceof DomainError) return { ok: false, code: error.code };
      this.logger.error(error instanceof Error ? error.stack : error);
      return { ok: false, code: 'InternalError' };
    }
  }

  async parse<I extends object>(
    schema: new () => I,
    body: unknown,
  ): Promise<I | null> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return null;
    }
    const input = plainToInstance(schema, body);
    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    return errors.length === 0 ? input : null;
  }

  private limiterOf(socket: RealtimeSocket): RateLimiter {
    let limiter = this.limiters.get(socket);
    if (!limiter) {
      limiter = new RateLimiter(EVENTS_PER_SECOND, EVENTS_BURST);
      this.limiters.set(socket, limiter);
    }
    return limiter;
  }
}
