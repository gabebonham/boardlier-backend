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

const RECONNECT_GRACE_MS = 5_000;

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
    return this.live.runInMatch(matchId, (live, afterCommit) => {
      const { room } = live;
      const seat = room.seatOf(user.id);
      if (!seat) throw new NotInMatchError();
      afterCommit(() => this.enterSeat(live, connectionId, seat.number));
      return Promise.resolve({
        seatNumber: seat.number,
        game: room.game,
      });
    });
  }

  submitAction(
    { cid, type, data }: MatchActionInput,
    seat: SeatRef | null,
  ): Promise<ActionOutput> {
    return this.commit(cid, seat, async ({ match, room }, seatNumber, now) => {
      // Só passar a vez de outro depende de quem está conectado.
      const needsPresence = type === 'pass' && data.targetSeatNumber != null;
      const connectedSeats = needsPresence
        ? await this.presence.connectedSeats(match.id.value, now)
        : new Set<number>();
      return () =>
        match.submitAction(type, data, cid, {
          game: room.game,
          seatNumber,
          hostSeatNumber: room.hostSeatNumber,
          connectedSeats,
          now,
          random: this.random,
        });
    });
  }

  undoAction(
    { cid }: UndoActionInput,
    seat: SeatRef | null,
  ): Promise<ActionOutput> {
    return this.commit(cid, seat, ({ match }, seatNumber, now) =>
      Promise.resolve(() => match.undo(seatNumber, cid, now)),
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
    this.notifier.sendDrag(
      matchId,
      { seatNumber, pieceId, x, y },
      this.presence.mayHaveOtherInstances(matchId),
    );
  }

  /**
   * Quem saiu por vontade própria some na hora. Quem caiu tem alguns segundos
   * para voltar: na Vercel, toda conexão é encerrada de tempos em tempos.
   */
  async leaveMatch(connectionId: string, isOnPurpose: boolean): Promise<void> {
    const graceMs = isOnPurpose ? 0 : RECONNECT_GRACE_MS;
    const matchId = await this.presence.disconnect(
      connectionId,
      graceMs,
      new Date(),
    );
    if (!matchId) return;
    if (isOnPurpose) {
      await this.live.sendPresence(matchId);
      return;
    }
    // Se esta instância morrer antes, o batimento das outras avisa.
    setTimeout(() => {
      this.live.sendPresence(matchId).catch(() => undefined);
    }, graceMs + 100).unref();
  }

  /** Batimento: renova a presença e recupera aviso perdido entre instâncias. */
  async syncLocalMatches(now: Date): Promise<void> {
    await this.presence.renew(now);
    for (const matchId of this.presence.localMatchIds()) {
      try {
        await this.live.refresh(matchId);
        await this.live.sendPresence(matchId, true);
      } catch (error) {
        // Sala vencida com alguém conectado: não pode parar as outras.
        if (!(error instanceof DomainError)) throw error;
      }
    }
  }

  /** API do módulo, usada por `chat`. Sempre a situação gravada no banco. */
  async getMatchChatContext(matchId: string): Promise<MatchChatContext> {
    const { match, room } = await this.live.load(matchId);
    this.live.forgetIfEmpty(matchId);
    return this.toChatContext({ match, room });
  }

  private async enterSeat(
    { match, room }: LiveMatch,
    connectionId: string,
    seatNumber: number,
  ): Promise<void> {
    const matchId = match.id.value;
    const now = new Date();
    const previousMatchId = this.presence.matchOf(connectionId);
    if (!this.notifier.attach(connectionId, { matchId, seatNumber })) {
      this.live.forgetIfEmpty(matchId);
      return;
    }
    if (previousMatchId && previousMatchId !== matchId) {
      await this.leaveMatch(connectionId, true);
    }
    await this.presence.connect({ connectionId, matchId, seatNumber }, now);
    this.notifier.sendView(match.viewFor(seatNumber, room.game, now));
    await this.live.sendPresence(matchId);
    match.registerJoin(seatNumber, now);
    await this.events.publishAll(match.pullDomainEvents());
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
    prepare: (
      live: LiveMatch,
      seatNumber: number,
      now: Date,
    ) => Promise<() => void>,
  ): Promise<ActionOutput> {
    if (!seat) return Promise.reject(new NotInMatchError());
    return this.live.runInMatch(seat.matchId, async (live, afterCommit) => {
      const { match } = live;
      const done =
        match.findEventByCid(cid) ??
        (match.hasEventsOutOfMemory()
          ? await this.matches.findMatchEventByCid(seat.matchId, cid)
          : null);
      if (done) return { seq: done.seq };

      const now = new Date();
      const mutate = await prepare(live, seat.seatNumber, now);
      await this.live.change(live, now, mutate, afterCommit);
      return { seq: match.seq };
    });
  }
}
