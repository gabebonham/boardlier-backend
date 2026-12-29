import { Injectable } from '@nestjs/common';
import { RealtimeServer } from '../../../../shared/presentation/ws/realtime-server.js';
import type {
  MatchPresenceOutput,
  PieceDragged,
  SeatRef,
} from '../../application/dtos/match.dto.js';
import type { MatchNotifier } from '../../application/ports/match-notifier.js';
import type { MatchView } from '../../domain/services/match-view.js';

@Injectable()
export class SocketMatchNotifier implements MatchNotifier {
  constructor(private readonly realtime: RealtimeServer) {}

  attach(connectionId: string, { matchId, seatNumber }: SeatRef): boolean {
    return this.realtime.attach(connectionId, matchId, seatNumber);
  }

  sendView(view: MatchView): void {
    this.realtime.toSeat(view.matchId, view.mySeatNumber, 'match:view', view);
  }

  sendDrag(matchId: string, drag: PieceDragged, isShared: boolean): void {
    const exceptSeat = drag.seatNumber;
    const emission = {
      matchId,
      event: 'match:drag',
      payload: drag,
      exceptSeat,
    };
    if (isShared) void this.realtime.toMatch(emission);
    else this.realtime.toLocalMatch(emission);
  }

  sendPresence(matchId: string, presence: MatchPresenceOutput): void {
    const event = 'match:presence';
    this.realtime.toLocalMatch({ matchId, event, payload: presence });
  }
}
