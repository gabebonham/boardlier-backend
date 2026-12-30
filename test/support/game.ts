import type { GameDefinition } from '../../src/modules/matches/domain/entities/game-definition.js';

/** Jogo com tudo ligado. Cada carta tem uma chave só dela. */
export const aGame = (
  overrides: Partial<GameDefinition> = {},
): GameDefinition => ({
  name: 'Jogo de teste',
  minPlayers: 2,
  maxPlayers: 4,
  mainInstrument: 'BOARD',
  hasPieces: true,
  hasCards: true,
  hasDice: true,
  hasTimer: true,
  hasChat: true,
  allowsPrivateMessages: true,
  boardColumns: 8,
  boardRows: 8,
  boardImageKey: null,
  boardImageRatio: null,
  diceCount: 2,
  diceSides: 6,
  timerSeconds: 60,
  hasTurns: true,
  mode: 'VERSUS',
  winCondition: 'LAST_STANDING',
  lossCondition: null,
  initialHandSize: 3,
  isHandPublic: false,
  cards: Array.from({ length: 30 }, (_, i) => ({
    key: `card-${i}`,
    name: `Carta ${i}`,
    suit: null,
    text: null,
    color: '#e94f37',
    quantity: 1,
    imageKey: null,
  })),
  pieces: [
    {
      key: 'pawn',
      name: 'Peão',
      shape: 'PAWN',
      color: '#3f88c5',
      quantity: 2,
      sizePercent: 8,
      imageKey: null,
    },
    {
      key: 'free',
      name: 'Ficha',
      shape: 'DISC',
      color: '#44bba4',
      quantity: 0,
      sizePercent: 5,
      imageKey: null,
    },
  ],
  playerFields: [
    {
      key: 'life',
      name: 'Vida',
      isNumeric: true,
      isPublic: true,
      initialValue: '10',
    },
    {
      key: 'goal',
      name: 'Objetivo',
      isNumeric: false,
      isPublic: false,
      initialValue: '',
    },
  ],
  startingPieces: [{ pieceKey: 'pawn', x: 10, y: 20.5, rotation: 0 }],
  ...overrides,
});

/** Só o começo é de PNG de verdade: o servidor não decodifica a imagem. */
export function aPng(size = 64): Buffer {
  const content = Buffer.alloc(size, 7);
  content.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return content;
}
