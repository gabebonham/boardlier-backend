export const ACTION_TYPES = [
  'draw',
  'flip',
  'play',
  'disc',
  'back',
  'give',
  'tpick',
  'tdisc',
  'tflip',
  'tclear',
  'dpick',
  'mix',
  'put',
  'move',
  'rot',
  'rm',
  'roll',
  'time',
  'pass',
  'field',
  'exit',
  'msg',
  'gfim',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const GROUP_RESULTS = ['WON', 'LOST'] as const;
export type GroupResult = (typeof GROUP_RESULTS)[number];

export type MatchStatus = 'ACTIVE' | 'FINISHED';

export interface CardInstance {
  readonly cardId: string;
  readonly cardKey: string;
}

export interface TableCard extends CardInstance {
  readonly seatNumber: number;
  readonly isFaceDown: boolean;
}

export interface PieceInstance {
  readonly pieceId: string;
  readonly pieceKey: string;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
}

export interface MatchMessage {
  readonly seatNumber: number;
  readonly targetSeatNumber: number | null;
  readonly text: string;
}

export interface MatchPlayer {
  readonly seatNumber: number;
  readonly name: string;
  hand: CardInstance[];
  fieldValues: { readonly fieldKey: string; value: string }[];
  exitOrder: number | null;
}

/**
 * Estado completo. Nunca sai do servidor: só `viewFor` gera o que é enviado.
 * Só tem dados simples, para ser gravado em JSON sem conversão.
 */
export interface MatchState {
  players: MatchPlayer[];
  currentSeatNumber: number | null;
  round: number;
  turnNumber: number;
  /** A primeira é a de cima. */
  deck: CardInstance[];
  /** A última é a de cima. */
  discard: CardInstance[];
  table: TableCard[];
  /** A última fica por cima das outras. */
  pieces: PieceInstance[];
  dice: number[];
  timerEndsAt: string | null;
  messages: MatchMessage[];
  winnerSeatNumber: number | null;
  loserSeatNumber: number | null;
  groupResult: GroupResult | null;
}

/** O que o cliente pede. Sorteio, hora e autor nunca vêm daqui. */
export interface MatchActionData {
  readonly count?: number | null;
  readonly cardId?: string | null;
  readonly isFaceDown?: boolean | null;
  readonly includesDiscard?: boolean | null;
  readonly pieceId?: string | null;
  readonly pieceKey?: string | null;
  readonly x?: number | null;
  readonly y?: number | null;
  readonly targetSeatNumber?: number | null;
  readonly fieldKey?: string | null;
  readonly value?: string | null;
  readonly text?: string | null;
  readonly result?: GroupResult | null;
}

/** O pedido mais o que o servidor resolveu. */
export interface MatchEventData extends MatchActionData {
  readonly cardKey?: string | null;
  readonly deckOrder?: readonly string[];
  readonly dice?: readonly number[];
  readonly timerEndsAt?: string | null;
}

export interface MatchEvent {
  readonly seq: number;
  readonly seatNumber: number;
  readonly cid: string | null;
  readonly type: ActionType;
  readonly undoneSeq: number | null;
  readonly turnNumber: number;
  readonly data: MatchEventData;
  readonly createdAt: Date;
}
