import { Inject, Injectable } from '@nestjs/common';
import { EventBus } from '@nestjs/cqrs';
import type { AuthenticatedUser } from '../../../../shared/application/authenticated-user.js';
import { DomainError } from '../../../../shared/domain/domain-error.js';
import { NotInMatchError } from '../../domain/errors/match.errors.js';
import { MATCH_REPOSITORY } from '../../domain/repositories/match.repository.js';
import type { MatchRepository } from '../../domain/repositories/match.repository.js';
import { RANDOMNESS } from '../../domain/services/randomness.js';
import type { Randomness } from '../../domain/services/randomness.js';
import type {
  ActionOutput,
  DragPieceInput,
  JoinMatchInput,
  JoinMatchOutput,
  MatchActionInput,
  MatchChatContext,
  SeatRef,
  UndoActionInput,
} from '../dtos/match.dto.js';
import { MATCH_NOTIFIER } from '../ports/match-notifier.js';
import type { MatchNotifier } from '../ports/match-notifier.js';
import { LiveMatches, type LiveMatch } from './live-matches.js';
import { MatchPresence } from './match-presence.js';

@Injectable()
export class MatchesService {
  constructor(
    private readonly live: LiveMatches,
    private readonly presence: MatchPresence,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(MATCH_NOTIFIER) private readonly notifier: MatchNotifier,
    @Inject(RANDOMNESS) private readonly random: Randomness,
    private readonly events: EventBus,
  ) {}

  joinMatch(
    { matchId }: JoinMatchInput,
    connectionId: string,
    user: AuthenticatedUser,
  ): Promise<JoinMatchOutput> {
    return this.live.runInMatch(matchId, async (live) => {
      const { match, room } = live;
      const seat = room.seatOf(user.id);
      if (!seat) throw new NotInMatchError();

      const now = new Date();
      const previousMatchId = this.presence.matchOf(connectionId);
      if (
        this.notifier.attach(connectionId, { matchId, seatNumber: seat.number })
      ) {
        if (previousMatchId && previousMatchId !== matchId) {
          this.leaveMatch(connectionId);
        }
        this.presence.connect(connectionId, matchId, seat.number, now);
        this.notifier.sendView(match.viewFor(seat.number, room.game, now));
        this.live.sendPresence(live);
        match.registerJoin(seat.number, now);
        await this.publishEvents(live);
      } else {
        this.live.forgetIfEmpty(matchId);
      }
      return { seatNumber: seat.number, game: room.game };
    });
  }

  submitAction(
    { cid, type, data }: MatchActionInput,
    seat: SeatRef | null,
  ): Promise<ActionOutput> {
    return this.commit(cid, seat, ({ match, room }, seatNumber, now) =>
      match.submitAction(type, data, cid, {
        game: room.game,
        seatNumber,
        hostSeatNumber: room.hostSeatNumber,
        connectedSeats: this.presence.connectedSeats(match.id.value),
        now,
        random: this.random,
      }),
    );
  }

  undoAction(
    { cid }: UndoActionInput,
    seat: SeatRef | null,
  ): Promise<ActionOutput> {
    return this.commit(cid, seat, ({ match }, seatNumber, now) =>
      match.undo(seatNumber, cid, now),
    );
  }

  /** Sem fila, gravação nem confirmação. Se violar regra, é ignorado. */
  dragPiece({ pieceId, x, y }: DragPieceInput, seat: SeatRef | null): void {
    const live = seat && this.live.peek(seat.matchId);
    if (!live) return;
    const { seatNumber, matchId } = seat;
    try {
      live.match.assertCanDrag(pieceId, seatNumber, live.room.game);
    } catch (error) {
      if (error instanceof DomainError) return;
      throw error;
    }
    this.notifier.sendDrag(matchId, { seatNumber, pieceId, x, y });
  }

  leaveMatch(connectionId: string): void {
    const matchId = this.presence.disconnect(connectionId, new Date());
    const live = matchId && this.live.peek(matchId);
    if (!live) return;
    this.live.sendPresence(live);
    // Na fila, para não descartar a partida no meio de uma jogada.
    void this.live.runInRoom(live.room.id.value, () => {
      this.live.forgetIfEmpty(matchId);
      return Promise.resolve();
    });
  }

  /** API do módulo, usada por `chat`. */
  getMatchChatContext(matchId: string): Promise<MatchChatContext> {
    const cached = this.live.peek(matchId);
    return cached
      ? Promise.resolve(this.toChatContext(cached))
      : this.live.runInMatch(matchId, (live) =>
          Promise.resolve(this.toChatContext(live)),
        );
  }

  private toChatContext({ match, room }: LiveMatch): MatchChatContext {
    const { hasChat, mainInstrument, allowsPrivateMessages } = room.game;
    return {
      isFinished: match.status === 'FINISHED',
      hasAuxiliaryChat: hasChat && mainInstrument !== 'COMMUNICATION',
      allowsPrivateMessages,
      activeSeatNumbers: match.state.players
        .filter((player) => player.exitOrder === null)
        .map((player) => player.seatNumber),
    };
  }

  /** Um `cid` já processado devolve a mesma resposta (RT-002). */
  private commit(
    cid: string,
    seat: SeatRef | null,
    mutate: (live: LiveMatch, seatNumber: number, now: Date) => void,
  ): Promise<ActionOutput> {
    if (!seat) return Promise.reject(new NotInMatchError());
    return this.live.runInMatch(seat.matchId, async (live) => {
      const { match } = live;
      const done =
        match.findEventByCid(cid) ??
        (match.hasEventsOutOfMemory()
          ? await this.matches.findMatchEventByCid(seat.matchId, cid)
          : null);
      if (done) return { seq: done.seq };

      const now = new Date();
      await this.live.change(live, now, () =>
        mutate(live, seat.seatNumber, now),
      );
      return { seq: match.seq };
    });
  }

  private async publishEvents({ match }: LiveMatch): Promise<void> {
    await this.events.publishAll(match.pullDomainEvents());
  }
}
