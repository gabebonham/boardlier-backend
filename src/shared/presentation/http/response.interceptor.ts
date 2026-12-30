import { Injectable, StreamableFile } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import type { ApiResponse } from './api-response.js';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  T | ApiResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<T | ApiResponse<T>> {
    // No NestJS 12, o que é global também vale para os gateways.
    // A confirmação do socket não usa este envelope.
    if (context.getType() !== 'http') return next.handle();

    const response = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      map((data) =>
        // Arquivo sai como é, sem envelope.
        data instanceof StreamableFile
          ? data
          : {
              success: true,
              data: data ?? null,
              error: null,
              errorCode: null,
              statusCode: response.statusCode,
            },
      ),
    );
  }
}
