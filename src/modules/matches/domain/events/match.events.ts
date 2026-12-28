import type { DomainEvent } from '../../../../shared/domain/domain-event.js';

/** `aggregateId` é o id da partida. */
export class PlayerJoinedMatchEvent implements DomainEvent {
  constructor(
    readonly aggregateId: string,
    readonly seatNumber: number,
    readonly occurredAt: Date,
  ) {}
}

/** `aggregateId` é o id da sala. */
export class RoomExpiredEvent implements DomainEvent {
  constructor(
    readonly aggregateId: string,
    readonly matchId: string | null,
    readonly occurredAt: Date,
  ) {}
}
