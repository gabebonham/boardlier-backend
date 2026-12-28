import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  DomainError,
  type DomainErrorKind,
} from '../../domain/domain-error.js';
import type { ApiResponse } from './api-response.js';

const DOMAIN_STATUS: Record<DomainErrorKind, HttpStatus> = {
  validation: HttpStatus.BAD_REQUEST,
  unauthorized: HttpStatus.UNAUTHORIZED,
  forbidden: HttpStatus.FORBIDDEN,
  'not-found': HttpStatus.NOT_FOUND,
  conflict: HttpStatus.CONFLICT,
  rule: HttpStatus.UNPROCESSABLE_ENTITY,
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { statusCode, error, errorCode } = this.describe(exception);
    if (host.getType() !== 'http') return;
    const body: ApiResponse<never> = {
      success: false,
      data: null,
      error,
      errorCode,
      statusCode,
    };
    host.switchToHttp().getResponse<Response>().status(statusCode).json(body);
  }

  private describe(
    exception: unknown,
  ): Pick<ApiResponse<never>, 'statusCode' | 'error' | 'errorCode'> {
    if (exception instanceof DomainError) {
      return {
        statusCode: DOMAIN_STATUS[exception.kind],
        error: exception.message,
        errorCode: exception.code,
      };
    }
    if (exception instanceof HttpException) {
      return {
        statusCode: exception.getStatus(),
        error: this.messageOf(exception),
        errorCode: null,
      };
    }
    // Erros do body-parser (JSON inválido, corpo grande demais) não são HttpException.
    if (this.isClientError(exception)) {
      return {
        statusCode: exception.statusCode,
        error: exception.message,
        errorCode: null,
      };
    }
    // Detalhe interno vai para o log, nunca para o cliente.
    this.logger.error(exception instanceof Error ? exception.stack : exception);
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Erro interno do servidor',
      errorCode: null,
    };
  }

  private isClientError(
    exception: unknown,
  ): exception is Error & { statusCode: number } {
    return (
      exception instanceof Error &&
      'statusCode' in exception &&
      typeof exception.statusCode === 'number' &&
      exception.statusCode >= 400 &&
      exception.statusCode < 500
    );
  }

  private messageOf(exception: HttpException): string {
    const body = exception.getResponse();
    if (typeof body === 'object' && 'message' in body) {
      // O ValidationPipe devolve uma lista de mensagens.
      if (Array.isArray(body.message)) return body.message.join('; ');
    }
    return exception.message;
  }
}
