import {
  InvalidGameDefinitionError,
  InvalidPlayerRangeError,
  TooManyCardsError,
} from '../errors/room.errors.js';

export const MAIN_INSTRUMENTS = ['BOARD', 'CARDS', 'COMMUNICATION'] as const;
export type MainInstrument = (typeof MAIN_INSTRUMENTS)[number];

export const GAME_MODES = ['VERSUS', 'COOPERATIVE'] as const;
export type GameMode = (typeof GAME_MODES)[number];

export const WIN_CONDITIONS = [
  'FIRST_OUT',
  'LAST_STANDING',
  'FIRST_OUT_LOSES',
] as const;
export type WinCondition = (typeof WIN_CONDITIONS)[number];

export const LOSS_CONDITIONS = ['ANY_OUT', 'ALL_OUT'] as const;
export type LossCondition = (typeof LOSS_CONDITIONS)[number];

export const PIECE_SHAPES = [
  'PAWN',
  'DISC',
  'CUBE',
  'FLAG',
  'HOUSE',
  'MARKER',
  'STAR',
  'ROOK',
  'KNIGHT',
  'BISHOP',
  'QUEEN',
  'KING',
] as const;
export type PieceShape = (typeof PIECE_SHAPES)[number];

export interface CardDefinition {
  readonly key: string;
  readonly name: string;
  readonly suit: string | null;
  readonly text: string | null;
  readonly color: string;
  readonly quantity: number;
  /** Quando há, a imagem ocupa a carta inteira. */
  readonly imageKey: string | null;
}

export interface PieceDefinition {
  readonly key: string;
  readonly name: string;
  readonly shape: PieceShape;
  readonly color: string;
  /** 0 = livre */
  readonly quantity: number;
  readonly sizePercent: number;
  /** Quando há, aparece no lugar do modelo. */
  readonly imageKey: string | null;
}

export interface PlayerFieldDefinition {
  readonly key: string;
  readonly name: string;
  readonly isNumeric: boolean;
  readonly isPublic: boolean;
  readonly initialValue: string;
}

/** `x` e `y` em % da mesa. */
export interface StartingPiece {
  readonly pieceKey: string;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
}

/** Cópia do jogo. Não muda depois que a sala é criada. */
export interface GameDefinition {
  readonly name: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly mainInstrument: MainInstrument;
  readonly hasPieces: boolean;
  readonly hasCards: boolean;
  readonly hasDice: boolean;
  readonly hasTimer: boolean;
  readonly hasChat: boolean;
  readonly allowsPrivateMessages: boolean;
  readonly boardColumns: number | null;
  readonly boardRows: number | null;
  /** Quando há, aparece no lugar do quadriculado. */
  readonly boardImageKey: string | null;
  /** Altura dividida pela largura da imagem. */
  readonly boardImageRatio: number | null;
  readonly diceCount: number | null;
  readonly diceSides: number | null;
  readonly timerSeconds: number | null;
  readonly hasTurns: boolean;
  readonly mode: GameMode;
  readonly winCondition: WinCondition | null;
  readonly lossCondition: LossCondition | null;
  readonly initialHandSize: number;
  readonly isHandPublic: boolean;
  readonly cards: readonly CardDefinition[];
  readonly pieces: readonly PieceDefinition[];
  readonly playerFields: readonly PlayerFieldDefinition[];
  readonly startingPieces: readonly StartingPiece[];
}

const MAX_DIFFERENT_CARDS = 500;
const MAX_IMAGES = 200;

/** Só dos instrumentos ligados, e uma vez cada: várias cartas podem dividir. */
export function gameImageKeys(game: GameDefinition): string[] {
  const keys = [
    ...(game.mainInstrument === 'BOARD' ? [game.boardImageKey] : []),
    ...(game.hasCards ? game.cards.map(({ imageKey }) => imageKey) : []),
    ...(game.hasPieces ? game.pieces.map(({ imageKey }) => imageKey) : []),
  ];
  // Sala criada antes das imagens não tem estes campos.
  return [...new Set(keys.filter((key) => key != null))];
}

const hasBoard = (game: GameDefinition): boolean =>
  game.boardImageKey
    ? Boolean(game.boardImageRatio)
    : Boolean(game.boardColumns && game.boardRows);

const hasRepeatedKey = (items: readonly { readonly key: string }[]): boolean =>
  new Set(items.map(({ key }) => key)).size !== items.length;

function assertInstruments(game: GameDefinition): void {
  const missing: readonly [boolean, string][] = [
    [
      game.mainInstrument === 'BOARD' && !hasBoard(game),
      'Informe as colunas e as linhas do tabuleiro, ou a imagem dele.',
    ],
    [
      game.mainInstrument === 'CARDS' && !game.hasCards,
      'Com cartas no centro, as cartas precisam estar ligadas.',
    ],
    [
      game.hasDice && !(game.diceCount && game.diceSides),
      'Informe a quantidade e os lados dos dados.',
    ],
    [game.hasTimer && !game.timerSeconds, 'Informe o tempo da ampulheta.'],
    [
      game.mode === 'VERSUS' && !game.winCondition,
      'Informe a condição de vitória.',
    ],
    [
      game.mode === 'COOPERATIVE' && !game.lossCondition,
      'Informe a condição de derrota.',
    ],
  ];
  const problem = missing.find(([isMissing]) => isMissing);
  if (problem) throw new InvalidGameDefinitionError(problem[1]);
}

function assertStartingPieces(game: GameDefinition): void {
  const placed = new Map<string, number>();
  for (const { pieceKey } of game.startingPieces) {
    placed.set(pieceKey, (placed.get(pieceKey) ?? 0) + 1);
  }
  for (const [key, count] of placed) {
    const piece = game.pieces.find((candidate) => candidate.key === key);
    if (!piece) {
      throw new InvalidGameDefinitionError(
        'Uma peça inicial usa um modelo que não existe.',
      );
    }
    if (piece.quantity > 0 && count > piece.quantity) {
      throw new InvalidGameDefinitionError(
        'Há mais peças iniciais do que a quantidade do modelo.',
      );
    }
  }
}

/** BR-009, BR-010 e BR-011. */
export function assertGameDefinition(game: GameDefinition): void {
  if (game.minPlayers > game.maxPlayers) throw new InvalidPlayerRangeError();
  if (game.cards.length > MAX_DIFFERENT_CARDS) throw new TooManyCardsError();
  if ([game.cards, game.pieces, game.playerFields].some(hasRepeatedKey)) {
    throw new InvalidGameDefinitionError('Há chaves repetidas no jogo.');
  }
  if (gameImageKeys(game).length > MAX_IMAGES) {
    throw new InvalidGameDefinitionError(
      `Um jogo online tem no máximo ${MAX_IMAGES} imagens.`,
    );
  }
  assertInstruments(game);
  assertStartingPieces(game);
}
