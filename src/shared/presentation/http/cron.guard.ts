import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const digest = (value: string): Buffer =>
  createHash('sha256').update(value).digest();

/** Só o cron da Vercel, que manda `Authorization: Bearer <CRON_SECRET>`. */
@Injectable()
export class CronGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const { authorization = '' } = context
      .switchToHttp()
      .getRequest<Request>().headers;
    const secret = this.config.get<string>('CRON_SECRET')?.trim();
    // Pelo resumo: a comparação leva o mesmo tempo com qualquer tamanho.
    if (
      !secret ||
      !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))
    ) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
