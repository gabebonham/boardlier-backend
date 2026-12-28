import { AggregateRoot } from '../../../../shared/domain/aggregate-root.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import {
  InvalidTargetError,
  MatchFinishedError,
  PlayerOutError,
  UndoNotAllowedError,
} from '../errors/match.errors.js';
import { PlayerJoinedMatchEvent } from '../events/match.events.js';
import {
  applyAction,
  assertCanAct,
  exitPlayer,
  isFinished,
  isUndoable,
  playerAt,
  type ActionContext,
} from '../services/match-engine.js';
import { setupMatch } from '../services/match-setup.js';
import { viewFor, type MatchView } from '../services/match-view.js';
import type { Randomness } from '../services/randomness.js';
import type { GameDefinition } from './game-definition.js';
import type {
  ActionType,
  MatchActionData,
  MatchEvent,
  MatchEventData,
  MatchState,
  MatchStatus,
} from './match-state.js';
import type { Seat } from './room.js';

export interface MatchProps {
  readonly roomId: string;
  seq: number;
  status: MatchStatus;
  state: MatchState;
  /** Estado antes da última jogada, só quando ela pode ser desfeita. */
  previousState: MatchState | null;
  /** As mais recentes, em ordem de `seq`. */
  events: MatchEvent[];
  readonly createdAt: Date;
}

export interface StartMatchProps {
  readonly roomId: string;
  readonly game: GameDefinition;
  readonly seats: readonly Seat[];
  readonly isFirstPlayerRandom: boolean;
}

interface Commit {
  readonly seatNumber: number;
  readonly cid: string | null;
  readonly type: ActionType;
  readonly data: MatchEventData;
  readonly undoneSeq?: number;
  readonly state: MatchState;
  readonly now: Date;
}

/** Jogadas mantidas em memória. As outras ficam só no banco. */
export const EVENTS_IN_MEMORY = 100;

export class Match extends AggregateRoot<MatchProps> {
  private savedSeq = this.props.seq;

  static create(
    { roomId, game, seats, isFirstPlayerRandom }: StartMatchProps,
    random: Randomness,
    now: Date,
  ): Match {
    return new Match({
      roomId,
      seq: 0,
      status: 'ACTIVE',
      state: setupMatch(game, seats, isFirstPlayerRandom, random),
      previousState: null,
      events: [],
      createdAt: now,
    });
  }

  static restore(props: MatchProps, id: UniqueEntityId): Match {
    return new Match(props, id);
  }

  get roomId(): string {
    return this.props.roomId;
  }
  get seq(): number {
    return this.props.seq;
  }
  get status(): MatchStatus {
    return this.props.status;
  }
  get state(): MatchState {
    return this.props.state;
  }
  get previousState(): MatchState | null {
    return this.props.previousState;
  }
  get recentEvents(): readonly MatchEvent[] {
    return this.props.events;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  /** `seq` do que está no banco e as jogadas que ainda não foram gravadas. */
  get lastSavedSeq(): number {
    return this.savedSeq;
  }
  get unsavedEvents(): readonly MatchEvent[] {
    return this.props.events.filter((event) => event.seq > this.savedSeq);
  }
  markAsSaved(): void {
    this.savedSeq = this.props.seq;
  }

  findEventByCid(cid: string): MatchEvent | null {
    return this.props.events.find((event) => event.cid === cid) ?? null;
  }

  hasEventsOutOfMemory(): boolean {
    return this.props.seq > this.props.events.length;
  }

  isPlayerOut(seatNumber: number): boolean {
    return playerAt(this.props.state, seatNumber).exitOrder !== null;
  }

  registerJoin(seatNumber: number, now: Date): void {
    this.addDomainEvent(
      new PlayerJoinedMatchEvent(this.id.value, seatNumber, now),
    );
  }

  submitAction(
    type: ActionType,
    data: MatchActionData,
    cid: string,
    context: ActionContext,
  ): void {
    this.assertActive();
    const before = this.props.state;
    const applied = applyAction(before, type, data, context);
    this.commit({
      seatNumber: context.seatNumber,
      cid,
      type,
      data: applied.data,
      state: applied.state,
      now: context.now,
    });
    this.props.previousState = isUndoable({ type, data: applied.data })
      ? before
      : null;
  }

  /** Confere o arraste. A posição não é gravada (RT-009). */
  assertCanDrag(
    pieceId: string,
    seatNumber: number,
    game: GameDefinition,
  ): void {
    this.assertActive();
    assertCanAct(this.props.state, 'move', { game, seatNumber });
    if (!this.props.state.pieces.some((piece) => piece.pieceId === pieceId)) {
      throw new InvalidTargetError();
    }
  }

  canUndo(seatNumber: number): boolean {
    const last = this.props.events.at(-1);
    return (
      this.props.status === 'ACTIVE' &&
      this.props.previousState !== null &&
      last?.undoneSeq === null &&
      last.seatNumber === seatNumber &&
      !this.isPlayerOut(seatNumber)
    );
  }

  undo(seatNumber: number, cid: string, now: Date): void {
    this.assertActive();
    if (this.isPlayerOut(seatNumber)) throw new PlayerOutError();
    const last = this.props.events.at(-1);
    const { previousState } = this.props;
    if (!last || !previousState || !this.canUndo(seatNumber)) {
      throw new UndoNotAllowedError();
    }
    this.commit({
      seatNumber,
      cid,
      type: last.type,
      data: {},
      undoneSeq: last.seq,
      state: previousState,
      now,
    });
    this.props.previousState = null;
  }

  /** Remoção pelo anfitrião: equivale ao `exit` do removido. */
  removePlayer(seatNumber: number, game: GameDefinition, now: Date): void {
    this.assertActive();
    if (this.isPlayerOut(seatNumber)) throw new PlayerOutError();
    const state = structuredClone(this.props.state);
    exitPlayer(state, game, seatNumber);
    this.commit({
      seatNumber,
      cid: null,
      type: 'exit',
      data: {},
      state,
      now,
    });
    this.props.previousState = null;
  }

  viewFor(seatNumber: number, game: GameDefinition, now: Date): MatchView {
    return viewFor(
      {
        matchId: this.id.value,
        seq: this.props.seq,
        status: this.props.status,
        state: this.props.state,
        events: this.props.events,
        game,
        canUndo: this.canUndo(seatNumber),
        now,
      },
      seatNumber,
    );
  }

  assertActive(): void {
    if (this.props.status === 'FINISHED') throw new MatchFinishedError();
  }

  private commit({ state, now, undoneSeq, ...event }: Commit): void {
    this.props.seq += 1;
    this.props.events = [
      ...this.props.events,
      {
        ...event,
        seq: this.props.seq,
        undoneSeq: undoneSeq ?? null,
        turnNumber: this.props.state.turnNumber,
        createdAt: now,
      },
    ].slice(-EVENTS_IN_MEMORY);
    this.props.state = state;
    if (isFinished(state)) this.props.status = 'FINISHED';
  }
}
