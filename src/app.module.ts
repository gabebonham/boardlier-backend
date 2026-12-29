import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { ScheduleModule } from '@nestjs/schedule';
import { ChatModule } from './modules/chat/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { MatchesModule } from './modules/matches/index.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { RedisModule } from './shared/infrastructure/redis/redis.module.js';
import { AuthModule } from './shared/presentation/auth/auth.module.js';
import { HealthController } from './shared/presentation/http/health.controller.js';
import { HttpExceptionFilter } from './shared/presentation/http/http-exception.filter.js';
import { ResponseInterceptor } from './shared/presentation/http/response.interceptor.js';
import { ThrottleGuard } from './shared/presentation/http/throttle.guard.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    CqrsModule.forRoot(),
    RedisModule,
    DatabaseModule,
    AuthModule,
    IdentityModule,
    MatchesModule,
    ChatModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottleGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    },
  ],
})
export class AppModule {}
