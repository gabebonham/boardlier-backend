import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { catchError, type Observable } from 'rxjs';
import { SHARED_COUNTER } from '../../../../../shared/application/shared-counter.js';
import type { SharedCounter } from '../../../../../shared/application/shared-counter.js';
import { getClientIp } from '../../../../../shared/presentation/http/client-ip.js';
import { RoomNotFoundError } from '../../../domain/errors/room.errors.js';

const MAX_MISSES = 20;
const WINDOW_MS = 10 * 60 * 1000;

/** Limita, por IP, só os códigos errados: a sala de espera consulta sempre (NF-001). */
@Injectable()
export class RoomCodeAttemptsInterceptor implements NestInterceptor {
  constructor(
    @Inject(SHARED_COUNTER) private readonly counter: SharedCounter,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const ip = getClientIp(context.switchToHttp().getRequest<Request>());
    const key = `room-code:${ip}`;
    if ((await this.counter.count(key)) >= MAX_MISSES) {
      throw new HttpException(
        'Muitos códigos errados. Tente de novo em alguns minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return next.handle().pipe(
      catchError(async (error: unknown) => {
        if (error instanceof RoomNotFoundError) {
          await this.counter.add(key, WINDOW_MS);
        }
        throw error;
      }),
    );
  }
}
