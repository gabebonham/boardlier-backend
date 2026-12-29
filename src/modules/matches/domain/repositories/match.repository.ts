import type { MatchEvent } from '../entities/match-state.js';
import type { Match } from '../entities/match.js';
import type { Room } from '../entities/room.js';

export const MATCH_REPOSITORY = Symbol('MATCH_REPOSITORY');

/** O bastante para saber se uma cópia em memória ainda vale. */
export interface MatchVersion {
  readonly roomId: string;
  readonly seq: number;
  readonly hostSeatNumber: number;
}

export interface MatchRepository {
  findMatchVersion(id: string): Promise<MatchVersion | null>;
  findMatchById(id: string): Promise<Match | null>;
  findMatchEventByCid(matchId: string, cid: string): Promise<MatchEvent | null>;
  /** Grava a partida nova e a sala que começou na mesma transação (A-011). */
  addMatch(match: Match, room: Room): Promise<void>;
  /**
   * Grava as jogadas novas, o estado e a validade da sala na mesma transação
   * (RT-004). Falha se outra gravação já usou o mesmo `seq`.
   */
  updateMatch(id: string, match: Match, room: Room): Promise<void>;
}
