import { Logger } from '@nestjs/common';
import { EventsHandler } from '@nestjs/cqrs';
import type { IEventHandler } from '@nestjs/cqrs';
import { keepAlive } from '../../../../shared/application/keep-alive.js';
import {
  PlayerJoinedMatchEvent,
  RoomExpiredEvent,
} from '../../../matches/index.js';
import { ChatService } from '../services/chat.service.js';

const logger = new Logger('ChatEventHandlers');

/** Uma falha no chat não pode derrubar quem publicou o evento. */
async function logFailure(work: Promise<void>): Promise<void> {
  keepAlive(work);
  try {
    await work;
  } catch (error) {
    logger.error(error instanceof Error ? error.stack : error);
  }
}

@EventsHandler(PlayerJoinedMatchEvent)
export class SendChatStateHandler implements IEventHandler<PlayerJoinedMatchEvent> {
  constructor(private readonly chat: ChatService) {}

  handle({ aggregateId, seatNumber }: PlayerJoinedMatchEvent): Promise<void> {
    return logFailure(
      this.chat.sendChatState({ matchId: aggregateId, seatNumber }),
    );
  }
}

@EventsHandler(RoomExpiredEvent)
export class DeleteChatHandler implements IEventHandler<RoomExpiredEvent> {
  constructor(private readonly chat: ChatService) {}

  async handle({ matchId }: RoomExpiredEvent): Promise<void> {
    if (matchId) await logFailure(this.chat.deleteChatByMatch(matchId));
  }
}
