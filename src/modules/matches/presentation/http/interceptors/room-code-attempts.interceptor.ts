import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { catchError, throwError, type Observable } from 'rxjs';
import { WindowCounter } from '../../../../../shared/presentation/http/window-counter.js';
import { RoomNotFoundError } from '../../../domain/errors/room.errors.js';

const MAX_MISSES = 20;
const WINDOW_MS = 10 * 60 * 1000;

/** Limita, por IP, só os códigos errados: a sala de espera consulta sempre (NF-001). */
@Injectable()
export class RoomCodeAttemptsInterceptor implements NestInterceptor {
  private readonly misses = new WindowCounter(WINDOW_MS);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ip = context.switchToHttp().getRequest<Request>().ip ?? '';
    if (this.misses.count(ip) >= MAX_MISSES) {
      throw new HttpException(
        'Muitos códigos errados. Tente de novo em alguns minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof RoomNotFoundError) this.misses.add(ip);
        return throwError(() => error);
      }),
    );
  }
}
