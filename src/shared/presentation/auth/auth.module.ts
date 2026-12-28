import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const issuer = config.getOrThrow<string>('JWT_ISSUER');
        const audience = config.getOrThrow<string>('JWT_AUDIENCE');
        return {
          secret: config.getOrThrow<string>('JWT_SECRET'),
          signOptions: {
            algorithm: 'HS256',
            expiresIn:
              config.getOrThrow<NonNullable<JwtSignOptions['expiresIn']>>(
                'JWT_EXPIRES_IN',
              ),
            issuer,
            audience,
          },
          // Sem isto o guard aceitaria token de outro emissor ou audiência.
          verifyOptions: { algorithms: ['HS256'], issuer, audience },
        };
      },
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
  exports: [JwtModule],
})
export class AuthModule {}
