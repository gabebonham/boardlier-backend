import { Logger } from '@nestjs/common';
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
  private readonly logger = new Logger(MatchGateway.name);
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

  async handleDisconnect(
    socket: RealtimeSocket,
    reason?: string,
  ): Promise<void> {
    try {
      const isOnPurpose = reason === 'client namespace disconnect';
      await this.matches.leaveMatch(socket.id, isOnPurpose);
    } catch (error) {
      // Aqui não há a quem responder. O batimento corrige a presença.
      this.logger.warn(error instanceof Error ? error.message : error);
    }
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
