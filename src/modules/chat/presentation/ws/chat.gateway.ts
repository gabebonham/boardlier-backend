import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { RealtimeSocket } from '../../../../shared/presentation/ws/realtime-server.js';
import {
  WsHandler,
  type Ack,
} from '../../../../shared/presentation/ws/ws-handler.js';
import type { ChatHistoryOutput } from '../../application/dtos/chat.dto.js';
import { ChatService } from '../../application/services/chat.service.js';
import type { ChatReader } from '../../domain/repositories/chat-message.repository.js';
import {
  ChatHistoryMessage,
  MarkChatAsReadMessage,
  SendChatMessageMessage,
} from './chat.messages.js';

/** O assento vem de `match:join`: sem entrar na partida, não há chat. */
const seatOf = ({ data }: RealtimeSocket): ChatReader | null =>
  data.matchId !== undefined && data.seatNumber !== undefined
    ? { matchId: data.matchId, seatNumber: data.seatNumber }
    : null;

@WebSocketGateway()
export class ChatGateway {
  constructor(
    private readonly chat: ChatService,
    private readonly handler: WsHandler,
  ) {}

  @SubscribeMessage('chat:send')
  sendChatMessage(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<{ number: number }>> {
    return this.handler.handle(socket, SendChatMessageMessage, body, (input) =>
      this.chat.sendChatMessage(input, seatOf(socket)),
    );
  }

  @SubscribeMessage('chat:history')
  getAllChatMessages(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<ChatHistoryOutput>> {
    return this.handler.handle(socket, ChatHistoryMessage, body, (input) =>
      this.chat.getAllChatMessages(input, seatOf(socket)),
    );
  }

  @SubscribeMessage('chat:read')
  markChatAsRead(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack> {
    return this.handler.handle(
      socket,
      MarkChatAsReadMessage,
      body,
      async (input) => {
        await this.chat.markChatAsRead(input, seatOf(socket));
        return {};
      },
    );
  }
}
