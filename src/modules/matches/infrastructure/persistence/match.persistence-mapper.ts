import {
  Prisma,
  type Match as MatchRow,
  type MatchEvent as MatchEventRow,
} from '../../../../generated/prisma/client.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';
import type {
  MatchEvent,
  MatchEventData,
  MatchState,
} from '../../domain/entities/match-state.js';
import { Match } from '../../domain/entities/match.js';

const toJson = (value: object) => value as Prisma.InputJsonValue;

export const toMatchEvent = (row: MatchEventRow): MatchEvent => ({
  seq: row.seq,
  seatNumber: row.seatNumber,
  cid: row.cid,
  type: row.type,
  undoneSeq: row.undoneSeq,
  turnNumber: row.turnNumber,
  data: row.data as unknown as MatchEventData,
  createdAt: row.createdAt,
});

/** `events` precisa vir em ordem de `seq`. */
export const toMatch = (row: MatchRow & { events: MatchEventRow[] }): Match =>
  Match.restore(
    {
      roomId: row.roomId,
      seq: row.seq,
      status: row.status,
      state: row.state as unknown as MatchState,
      previousState: row.previousState as unknown as MatchState | null,
      // Fora da trava, outra instância pode gravar entre as duas consultas.
      events: row.events
        .filter((event) => event.seq <= row.seq)
        .map(toMatchEvent),
      createdAt: row.createdAt,
    },
    new UniqueEntityId(row.id),
  );

export const toMatchChanges = (match: Match) => ({
  seq: match.seq,
  status: match.status,
  state: toJson(match.state),
  previousState: match.previousState
    ? toJson(match.previousState)
    : Prisma.DbNull,
});

export const toMatchCreate = (match: Match) => ({
  id: match.id.value,
  roomId: match.roomId,
  createdAt: match.createdAt,
  ...toMatchChanges(match),
});

export const toMatchEventCreate = (matchId: string, event: MatchEvent) => ({
  ...event,
  matchId,
  data: toJson(event.data),
});
