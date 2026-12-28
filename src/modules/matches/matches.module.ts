import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { DatabaseModule } from '../../shared/infrastructure/database/database.module.js';
import { RealtimeModule } from '../../shared/presentation/ws/realtime.module.js';
import { IdentityModule } from '../identity/index.js';
import { MATCH_NOTIFIER } from './application/ports/match-notifier.js';
import { LiveMatches } from './application/services/live-matches.js';
import { MatchPresence } from './application/services/match-presence.js';
import { MatchesService } from './application/services/matches.service.js';
import { RoomsJobs } from './application/services/rooms.jobs.js';
import { RoomsService } from './application/services/rooms.service.js';
import { MATCH_REPOSITORY } from './domain/repositories/match.repository.js';
import { ROOM_REPOSITORY } from './domain/repositories/room.repository.js';
import { RANDOMNESS } from './domain/services/randomness.js';
import { PrismaMatchRepository } from './infrastructure/persistence/prisma-match.repository.js';
import { PrismaRoomRepository } from './infrastructure/persistence/prisma-room.repository.js';
import { CryptoRandomness } from './infrastructure/random/crypto-randomness.js';
import { RoomsController } from './presentation/http/controllers/rooms.controller.js';
import { MatchGateway } from './presentation/ws/match.gateway.js';
import { SocketMatchNotifier } from './presentation/ws/socket-match-notifier.js';

@Module({
  imports: [CqrsModule, DatabaseModule, RealtimeModule, IdentityModule],
  controllers: [RoomsController],
  providers: [
    RoomsService,
    RoomsJobs,
    MatchesService,
    LiveMatches,
    MatchPresence,
    MatchGateway,
    { provide: ROOM_REPOSITORY, useClass: PrismaRoomRepository },
    { provide: MATCH_REPOSITORY, useClass: PrismaMatchRepository },
    { provide: MATCH_NOTIFIER, useClass: SocketMatchNotifier },
    { provide: RANDOMNESS, useClass: CryptoRandomness },
  ],
  exports: [MatchesService],
})
export class MatchesModule {}
