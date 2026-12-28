import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { DatabaseModule } from '../../shared/infrastructure/database/database.module.js';
import { RealtimeModule } from '../../shared/presentation/ws/realtime.module.js';
import { MatchesModule } from '../matches/index.js';
import {
  DeleteChatHandler,
  SendChatStateHandler,
} from './application/event-handlers/match-events.handlers.js';
import { CHAT_NOTIFIER } from './application/ports/chat-notifier.js';
import { ChatThrottle } from './application/services/chat-throttle.js';
import { ChatService } from './application/services/chat.service.js';
import { CHAT_MESSAGE_REPOSITORY } from './domain/repositories/chat-message.repository.js';
import { CHAT_READ_MARKER_REPOSITORY } from './domain/repositories/chat-read-marker.repository.js';
import { PrismaChatMessageRepository } from './infrastructure/persistence/prisma-chat-message.repository.js';
import { PrismaChatReadMarkerRepository } from './infrastructure/persistence/prisma-chat-read-marker.repository.js';
import { ChatGateway } from './presentation/ws/chat.gateway.js';
import { SocketChatNotifier } from './presentation/ws/socket-chat-notifier.js';

@Module({
  imports: [CqrsModule, DatabaseModule, RealtimeModule, MatchesModule],
  providers: [
    ChatService,
    ChatThrottle,
    ChatGateway,
    SendChatStateHandler,
    DeleteChatHandler,
    { provide: CHAT_MESSAGE_REPOSITORY, useClass: PrismaChatMessageRepository },
    {
      provide: CHAT_READ_MARKER_REPOSITORY,
      useClass: PrismaChatReadMarkerRepository,
    },
    { provide: CHAT_NOTIFIER, useClass: SocketChatNotifier },
  ],
})
export class ChatModule {}
