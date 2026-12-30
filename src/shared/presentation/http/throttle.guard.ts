import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SHARED_COUNTER } from '../../application/shared-counter.js';
import type { SharedCounter } from '../../application/shared-counter.js';
import { WindowCounter } from '../../utils/window-counter.js';
import { getClientIp } from './client-ip.js';

const THROTTLE = 'throttle';
const WINDOW_MS = 60_000;

/** Doze celulares na mesma rede consultando a sala a cada 3 s = 240 por minuto. */
const DEFAULT_LIMIT = 600;

interface RouteLimit {
  readonly limit: number;
  /** Conta por instância, sem gastar o Redis. Para rota muito chamada. */
  readonly isLocal: boolean;
}

/** Limite por minuto e por IP, só desta rota. */
export const Throttle = (limit: number, { isLocal = false } = {}) =>
  SetMetadata<string, RouteLimit>(THROTTLE, { limit, isLocal });

/**
 * Limite de frequência do REST (NF-002). O do socket fica no `WsHandler`. O geral
 * conta por instância, para não consultar o Redis em todo pedido.
 */
@Injectable()
export class ThrottleGuard implements CanActivate {
  private readonly local = new WindowCounter();

  constructor(
    private readonly reflector: Reflector,
    @Inject(SHARED_COUNTER) private readonly shared: SharedCounter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const ip = getClientIp(context.switchToHttp().getRequest<Request>());
    const routeLimit = this.reflector.get<RouteLimit | undefined>(
      THROTTLE,
      context.getHandler(),
    );
    const key = routeLimit
      ? `${context.getClass().name}.${context.getHandler().name}:${ip}`
      : ip;
    const count =
      routeLimit && !routeLimit.isLocal
        ? await this.shared.add(key, WINDOW_MS)
        : this.local.add(key, WINDOW_MS);
    if (count > (routeLimit?.limit ?? DEFAULT_LIMIT)) {
      throw new HttpException(
        'Muitos pedidos. Tente de novo em um minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
