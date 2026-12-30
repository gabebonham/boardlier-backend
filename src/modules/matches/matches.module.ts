import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CqrsModule } from '@nestjs/cqrs';
import { DatabaseModule } from '../../shared/infrastructure/database/database.module.js';
import { RedisService } from '../../shared/infrastructure/redis/redis.service.js';
import { RealtimeModule } from '../../shared/presentation/ws/realtime.module.js';
import { isOnVercel } from '../../shared/utils/is-on-vercel.js';
import { IdentityModule } from '../identity/index.js';
import { IMAGE_STORAGE } from './application/ports/image-storage.js';
import type { ImageStorage } from './application/ports/image-storage.js';
import { MATCH_NOTIFIER } from './application/ports/match-notifier.js';
import { PRESENCE_STORE } from './application/ports/presence-store.js';
import type { PresenceStore } from './application/ports/presence-store.js';
import { LiveMatches } from './application/services/live-matches.js';
import { MatchPresence } from './application/services/match-presence.js';
import { MatchesService } from './application/services/matches.service.js';
import { RoomImagesService } from './application/services/room-images.service.js';
import { RoomsJobs } from './application/services/rooms.jobs.js';
import { RoomsService } from './application/services/rooms.service.js';
import { MATCH_REPOSITORY } from './domain/repositories/match.repository.js';
import { ROOM_IMAGE_REPOSITORY } from './domain/repositories/room-image.repository.js';
import { ROOM_REPOSITORY } from './domain/repositories/room.repository.js';
import { RANDOMNESS } from './domain/services/randomness.js';
import { BlobImageStorage } from './infrastructure/images/blob-image-storage.js';
import { FileImageStorage } from './infrastructure/images/file-image-storage.js';
import { PrismaMatchRepository } from './infrastructure/persistence/prisma-match.repository.js';
import { PrismaRoomImageRepository } from './infrastructure/persistence/prisma-room-image.repository.js';
import { PrismaRoomRepository } from './infrastructure/persistence/prisma-room.repository.js';
import { MemoryPresenceStore } from './infrastructure/presence/memory-presence-store.js';
import { RedisPresenceStore } from './infrastructure/presence/redis-presence-store.js';
import { CryptoRandomness } from './infrastructure/random/crypto-randomness.js';
import { MaintenanceController } from './presentation/http/controllers/maintenance.controller.js';
import { RoomImagesController } from './presentation/http/controllers/room-images.controller.js';
import { RoomsController } from './presentation/http/controllers/rooms.controller.js';
import { MatchGateway } from './presentation/ws/match.gateway.js';
import { SocketMatchNotifier } from './presentation/ws/socket-match-notifier.js';

@Module({
  imports: [CqrsModule, DatabaseModule, RealtimeModule, IdentityModule],
  controllers: [RoomsController, RoomImagesController, MaintenanceController],
  providers: [
    RoomsService,
    RoomImagesService,
    RoomsJobs,
    MatchesService,
    LiveMatches,
    MatchPresence,
    MatchGateway,
    { provide: ROOM_REPOSITORY, useClass: PrismaRoomRepository },
    { provide: ROOM_IMAGE_REPOSITORY, useClass: PrismaRoomImageRepository },
    {
      provide: IMAGE_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ImageStorage =>
        isOnVercel()
          ? new BlobImageStorage()
          : new FileImageStorage(
              config.get<string>('IMAGES_DIR') ||
                join(tmpdir(), 'boardlier-images'),
            ),
    },
    { provide: MATCH_REPOSITORY, useClass: PrismaMatchRepository },
    { provide: MATCH_NOTIFIER, useClass: SocketMatchNotifier },
    { provide: RANDOMNESS, useClass: CryptoRandomness },
    {
      provide: PRESENCE_STORE,
      inject: [RedisService],
      useFactory: (redis: RedisService): PresenceStore =>
        redis.isConfigured
          ? new RedisPresenceStore(redis)
          : new MemoryPresenceStore(),
    },
  ],
  exports: [MatchesService],
})
export class MatchesModule {}
