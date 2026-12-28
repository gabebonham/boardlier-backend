import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/infrastructure/database/database.module.js';
import { AuthModule } from '../../shared/presentation/auth/auth.module.js';
import { TOKEN_ISSUER } from './application/ports/token-issuer.js';
import { GuestsService } from './application/services/guests.service.js';
import { GUEST_REPOSITORY } from './domain/repositories/guest.repository.js';
import { PrismaGuestRepository } from './infrastructure/persistence/prisma-guest.repository.js';
import { JwtTokenIssuer } from './infrastructure/tokens/jwt-token-issuer.js';
import { GuestsController } from './presentation/http/controllers/guests.controller.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [GuestsController],
  providers: [
    GuestsService,
    { provide: GUEST_REPOSITORY, useClass: PrismaGuestRepository },
    { provide: TOKEN_ISSUER, useClass: JwtTokenIssuer },
  ],
  exports: [GuestsService],
})
export class IdentityModule {}
