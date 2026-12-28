import type { GameDefinition } from '../../domain/entities/game-definition.js';
import type {
  ActionType,
  MatchActionData,
} from '../../domain/entities/match-state.js';

/** Assento de uma conexão que já fez `match:join`. */
export interface SeatRef {
  readonly matchId: string;
  readonly seatNumber: number;
}

export interface JoinMatchInput {
  readonly matchId: string;
}

export interface JoinMatchOutput {
  readonly seatNumber: number;
  readonly game: GameDefinition;
}

export interface MatchActionInput {
  readonly cid: string;
  readonly type: ActionType;
  readonly data: MatchActionData;
}

export interface UndoActionInput {
  readonly cid: string;
}

export interface ActionOutput {
  readonly seq: number;
}

export interface DragPieceInput {
  readonly pieceId: string;
  readonly x: number;
  readonly y: number;
}

export interface PieceDragged extends DragPieceInput {
  readonly seatNumber: number;
}

export interface MatchPresenceOutput {
  readonly connectedSeatNumbers: readonly number[];
  readonly hostSeatNumber: number;
}

/** O que o módulo `chat` precisa saber da partida. */
export interface MatchChatContext {
  readonly isFinished: boolean;
  /** Chat ligado no jogo e comunicação fora do instrumento principal. */
  readonly hasAuxiliaryChat: boolean;
  readonly allowsPrivateMessages: boolean;
  readonly activeSeatNumbers: readonly number[];
}
