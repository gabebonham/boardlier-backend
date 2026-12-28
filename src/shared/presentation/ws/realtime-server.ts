import { Injectable } from '@nestjs/common';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import type { AuthenticatedUser } from '../../application/authenticated-user.js';

/** O que o servidor sabe sobre uma conexão. Nada daqui vem do cliente. */
export interface SocketSession {
  user: AuthenticatedUser;
  matchId?: string;
  seatNumber?: number;
}

export type RealtimeSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  SocketSession
>;

export type RealtimeIoServer = Server<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  SocketSession
>;

const matchRoom = (matchId: string) => `match:${matchId}`;
const seatRoom = (matchId: string, seatNumber: number) =>
  `match:${matchId}:seat:${seatNumber}`;

/** Único ponto de saída do Socket.IO: por assento ou para a partida. */
@Injectable()
export class RealtimeServer {
  private server?: RealtimeIoServer;

  bind(server: RealtimeIoServer): void {
    this.server = server;
  }

  /** Prende a conexão ao assento. Devolve `false` se ela já caiu. */
  attach(connectionId: string, matchId: string, seatNumber: number): boolean {
    const socket = this.server?.sockets.sockets.get(connectionId);
    if (!socket?.connected) return false;

    const { matchId: oldMatch, seatNumber: oldSeat } = socket.data;
    if (oldMatch !== undefined && oldSeat !== undefined) {
      void socket.leave(matchRoom(oldMatch));
      void socket.leave(seatRoom(oldMatch, oldSeat));
    }
    socket.data.matchId = matchId;
    socket.data.seatNumber = seatNumber;
    void socket.join([matchRoom(matchId), seatRoom(matchId, seatNumber)]);
    return true;
  }

  toSeat(
    matchId: string,
    seatNumber: number,
    event: string,
    payload: object,
  ): void {
    this.server?.to(seatRoom(matchId, seatNumber)).emit(event, payload);
  }

  toMatch(
    matchId: string,
    event: string,
    payload: object,
    exceptSeat?: number,
  ): void {
    const target = this.server?.to(matchRoom(matchId));
    if (exceptSeat === undefined) target?.emit(event, payload);
    else target?.except(seatRoom(matchId, exceptSeat)).emit(event, payload);
  }
}
