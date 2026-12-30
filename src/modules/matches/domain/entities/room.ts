import { AggregateRoot } from '../../../../shared/domain/aggregate-root.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import {
  HostCannotBeRemovedError,
  HostOnlyError,
  ImageNotFoundError,
  NotEnoughPlayersError,
  RoomAlreadyStartedError,
  RoomFullError,
  SeatNotFoundError,
} from '../errors/room.errors.js';
import { RoomExpiredEvent } from '../events/match.events.js';
import {
  assertGameDefinition,
  gameImageKeys,
  type GameDefinition,
} from './game-definition.js';

export type RoomStatus = 'WAITING' | 'STARTED';

export interface Seat {
  readonly number: number;
  readonly guestId: string;
  readonly name: string;
}

export interface RoomProps {
  readonly code: string;
  status: RoomStatus;
  hostSeatNumber: number;
  readonly isFirstPlayerRandom: boolean;
  readonly game: GameDefinition;
  seats: readonly Seat[];
  matchId: string | null;
  expiresAt: Date;
  readonly createdAt: Date;
}

export interface CreateRoomProps {
  readonly code: string;
  readonly game: GameDefinition;
  readonly isFirstPlayerRandom: boolean;
  readonly host: Omit<Seat, 'number'>;
}

const IDLE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export class Room extends AggregateRoot<RoomProps> {
  static create({ host, ...props }: CreateRoomProps, now: Date): Room {
    assertGameDefinition(props.game);
    const room = new Room({
      ...props,
      status: 'WAITING',
      hostSeatNumber: 1,
      seats: [{ ...host, number: 1 }],
      matchId: null,
      expiresAt: now,
      createdAt: now,
    });
    room.touch(now);
    return room;
  }

  static restore(props: RoomProps, id: UniqueEntityId): Room {
    return new Room(props, id);
  }

  get code(): string {
    return this.props.code;
  }
  get status(): RoomStatus {
    return this.props.status;
  }
  get hostSeatNumber(): number {
    return this.props.hostSeatNumber;
  }
  get isFirstPlayerRandom(): boolean {
    return this.props.isFirstPlayerRandom;
  }
  get game(): GameDefinition {
    return this.props.game;
  }
  get seats(): readonly Seat[] {
    return this.props.seats;
  }
  get matchId(): string | null {
    return this.props.matchId;
  }
  get expiresAt(): Date {
    return this.props.expiresAt;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  seatOf(guestId: string): Seat | null {
    return this.props.seats.find((seat) => seat.guestId === guestId) ?? null;
  }

  /** Quem já tem assento continua com ele (BR-004). */
  join(guest: Omit<Seat, 'number'>, now: Date): void {
    if (this.seatOf(guest.guestId)) return;
    if (this.props.status !== 'WAITING') throw new RoomAlreadyStartedError();
    if (this.props.seats.length >= this.props.game.maxPlayers) {
      throw new RoomFullError();
    }
    const taken = new Set(this.props.seats.map((seat) => seat.number));
    let number = 1;
    while (taken.has(number)) number += 1;
    this.props.seats = [...this.props.seats, { ...guest, number }].sort(
      (a, b) => a.number - b.number,
    );
    this.touch(now);
  }

  assertCanStart(guestId: string): void {
    this.assertHost(guestId);
    if (this.props.status !== 'WAITING') throw new RoomAlreadyStartedError();
    if (this.props.seats.length < this.props.game.minPlayers) {
      throw new NotEnoughPlayersError();
    }
  }

  start(guestId: string, matchId: string, now: Date): void {
    this.assertCanStart(guestId);
    this.props.status = 'STARTED';
    this.props.matchId = matchId;
    this.touch(now);
  }

  /** Depois do começo, as imagens não mudam. */
  assertCanAddImage(guestId: string, key: string): void {
    this.assertHost(guestId);
    if (this.props.status !== 'WAITING') throw new RoomAlreadyStartedError();
    if (!gameImageKeys(this.props.game).includes(key)) {
      throw new ImageNotFoundError();
    }
  }

  assertCanRemove(guestId: string, seatNumber: number): void {
    this.assertHost(guestId);
    if (!this.props.seats.some((seat) => seat.number === seatNumber)) {
      throw new SeatNotFoundError();
    }
    if (seatNumber === this.props.hostSeatNumber) {
      throw new HostCannotBeRemovedError();
    }
  }

  /** Antes do começo. Durante a partida, a remoção é uma saída (`Match`). */
  freeSeat(guestId: string, seatNumber: number, now: Date): void {
    this.assertCanRemove(guestId, seatNumber);
    if (this.props.status !== 'WAITING') throw new RoomAlreadyStartedError();
    this.props.seats = this.props.seats.filter(
      (seat) => seat.number !== seatNumber,
    );
    this.touch(now);
  }

  /** O próximo assento conectado assume. Devolve `false` se não há nenhum. */
  transferHost(connectedSeats: ReadonlySet<number>): boolean {
    const candidates = this.props.seats
      .map((seat) => seat.number)
      .filter(
        (number) =>
          number !== this.props.hostSeatNumber && connectedSeats.has(number),
      );
    const next =
      candidates.find((number) => number > this.props.hostSeatNumber) ??
      candidates[0];
    if (next === undefined) return false;
    this.props.hostSeatNumber = next;
    return true;
  }

  touch(now: Date): void {
    this.props.expiresAt = new Date(now.getTime() + IDLE_LIFETIME_MS);
  }

  isExpired(now: Date): boolean {
    return this.props.expiresAt <= now;
  }

  expire(now: Date): void {
    this.addDomainEvent(
      new RoomExpiredEvent(this.id.value, this.props.matchId, now),
    );
  }

  private assertHost(guestId: string): void {
    if (this.seatOf(guestId)?.number !== this.props.hostSeatNumber) {
      throw new HostOnlyError();
    }
  }
}
