import {
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { WindowCounter } from './window-counter.js';

const THROTTLE = 'throttle';
const WINDOW_MS = 60_000;

/** Doze celulares na mesma rede consultando a sala a cada 3 s = 240 por minuto. */
const DEFAULT_LIMIT = 600;

/** Limite por minuto e por IP, só desta rota. */
export const Throttle = (limit: number) => SetMetadata(THROTTLE, limit);

/** Limite de frequência do REST (NF-002). O do socket fica no `WsHandler`. */
@Injectable()
export class ThrottleGuard implements CanActivate {
  private readonly counter = new WindowCounter(WINDOW_MS);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const { ip = '' } = context.switchToHttp().getRequest<Request>();
    const routeLimit = this.reflector.get<number | undefined>(
      THROTTLE,
      context.getHandler(),
    );
    const key = routeLimit
      ? `${ip} ${context.getClass().name}.${context.getHandler().name}`
      : ip;
    if (this.counter.add(key) > (routeLimit ?? DEFAULT_LIMIT)) {
      throw new HttpException(
        'Muitos pedidos. Tente de novo em um minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
