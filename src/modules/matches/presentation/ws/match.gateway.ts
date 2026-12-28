import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { OnGatewayDisconnect } from '@nestjs/websockets';
import { RateLimiter } from '../../../../shared/presentation/ws/rate-limiter.js';
import type { RealtimeSocket } from '../../../../shared/presentation/ws/realtime-server.js';
import {
  WsHandler,
  type Ack,
} from '../../../../shared/presentation/ws/ws-handler.js';
import type {
  ActionOutput,
  JoinMatchOutput,
  SeatRef,
} from '../../application/dtos/match.dto.js';
import { MatchesService } from '../../application/services/matches.service.js';
import {
  DragPieceMessage,
  JoinMatchMessage,
  MatchActionMessage,
  UndoActionMessage,
} from './match.messages.js';

const DRAGS_PER_SECOND = 15;

const seatOf = ({ data }: RealtimeSocket): SeatRef | null =>
  data.matchId !== undefined && data.seatNumber !== undefined
    ? { matchId: data.matchId, seatNumber: data.seatNumber }
    : null;

@WebSocketGateway()
export class MatchGateway implements OnGatewayDisconnect<RealtimeSocket> {
  private readonly dragLimiters = new WeakMap<RealtimeSocket, RateLimiter>();

  constructor(
    private readonly matches: MatchesService,
    private readonly handler: WsHandler,
  ) {}

  @SubscribeMessage('match:join')
  joinMatch(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<JoinMatchOutput>> {
    return this.handler.handle(socket, JoinMatchMessage, body, (input) =>
      this.matches.joinMatch(input, socket.id, socket.data.user),
    );
  }

  @SubscribeMessage('match:action')
  submitAction(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<ActionOutput>> {
    return this.handler.handle(socket, MatchActionMessage, body, (input) =>
      this.matches.submitAction(input, seatOf(socket)),
    );
  }

  @SubscribeMessage('match:undo')
  undoAction(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<Ack<ActionOutput>> {
    return this.handler.handle(socket, UndoActionMessage, body, (input) =>
      this.matches.undoAction(input, seatOf(socket)),
    );
  }

  /** Sem confirmação. O que passa do limite é descartado (RT-009). */
  @SubscribeMessage('match:drag')
  async dragPiece(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    if (!this.dragLimiterOf(socket).take()) return;
    const input = await this.handler.parse(DragPieceMessage, body);
    if (input) this.matches.dragPiece(input, seatOf(socket));
  }

  handleDisconnect(socket: RealtimeSocket): void {
    this.matches.leaveMatch(socket.id);
  }

  private dragLimiterOf(socket: RealtimeSocket): RateLimiter {
    let limiter = this.dragLimiters.get(socket);
    if (!limiter) {
      limiter = new RateLimiter(DRAGS_PER_SECOND, DRAGS_PER_SECOND);
      this.dragLimiters.set(socket, limiter);
    }
    return limiter;
  }
}
