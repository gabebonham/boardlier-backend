import { Injectable } from '@nestjs/common';
import { RealtimeServer } from '../../../../shared/presentation/ws/realtime-server.js';
import type {
  ChatMessageOutput,
  ChatState,
} from '../../application/dtos/chat.dto.js';
import type { ChatNotifier } from '../../application/ports/chat-notifier.js';
import type { ChatReader } from '../../domain/repositories/chat-message.repository.js';

@Injectable()
export class SocketChatNotifier implements ChatNotifier {
  constructor(private readonly realtime: RealtimeServer) {}

  sendMessage(matchId: string, message: ChatMessageOutput): void {
    const { seatNumber, targetSeatNumber } = message;
    if (targetSeatNumber === null) {
      this.realtime.toLocalMatch({
        matchId,
        event: 'chat:message',
        payload: message,
      });
      return;
    }
    for (const seat of [seatNumber, targetSeatNumber]) {
      this.realtime.toSeat(matchId, seat, 'chat:message', message);
    }
  }

  sendState({ matchId, seatNumber }: ChatReader, state: ChatState): void {
    this.realtime.toSeat(matchId, seatNumber, 'chat:state', state);
  }
}
