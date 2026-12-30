import {
  gameImageKeys,
  type GameDefinition,
} from '../../domain/entities/game-definition.js';
import type { Room } from '../../domain/entities/room.js';
import type { GameData, RoomOutput } from '../dtos/room.dto.js';

/** Copia campo a campo: só entra na sala o que o contrato descreve. */
export const toGameDefinition = (game: GameData): GameDefinition => ({
  name: game.name,
  minPlayers: game.minPlayers,
  maxPlayers: game.maxPlayers,
  mainInstrument: game.mainInstrument,
  hasPieces: game.hasPieces,
  hasCards: game.hasCards,
  hasDice: game.hasDice,
  hasTimer: game.hasTimer,
  hasChat: game.hasChat,
  allowsPrivateMessages: game.allowsPrivateMessages,
  boardColumns: game.boardColumns ?? null,
  boardRows: game.boardRows ?? null,
  boardImageKey: game.boardImageKey ?? null,
  boardImageRatio: game.boardImageRatio ?? null,
  diceCount: game.diceCount ?? null,
  diceSides: game.diceSides ?? null,
  timerSeconds: game.timerSeconds ?? null,
  hasTurns: game.hasTurns,
  mode: game.mode,
  winCondition: game.winCondition ?? null,
  lossCondition: game.lossCondition ?? null,
  initialHandSize: game.initialHandSize,
  isHandPublic: game.isHandPublic,
  cards: game.cards.map(
    ({ key, name, suit, text, color, quantity, imageKey }) => ({
      key,
      name,
      suit: suit ?? null,
      text: text ?? null,
      color,
      quantity,
      imageKey: imageKey ?? null,
    }),
  ),
  pieces: game.pieces.map(
    ({ key, name, shape, color, quantity, sizePercent, imageKey }) => ({
      key,
      name,
      shape,
      color,
      quantity,
      sizePercent,
      imageKey: imageKey ?? null,
    }),
  ),
  playerFields: game.playerFields.map(
    ({ key, name, isNumeric, isPublic, initialValue }) => ({
      key,
      name,
      isNumeric,
      isPublic,
      initialValue,
    }),
  ),
  startingPieces: game.startingPieces.map(({ pieceKey, x, y, rotation }) => ({
    pieceKey,
    x,
    y,
    rotation,
  })),
});

export const toRoomOutput = (
  room: Room,
  guestId: string,
  missingImageKeys: readonly string[],
): RoomOutput => ({
  id: room.id.value,
  code: room.code,
  status: room.status,
  gameName: room.game.name,
  minPlayers: room.game.minPlayers,
  maxPlayers: room.game.maxPlayers,
  hostSeatNumber: room.hostSeatNumber,
  mySeatNumber: room.seatOf(guestId)?.number ?? null,
  matchId: room.matchId,
  seats: room.seats.map(({ number, name }) => ({ number, name })),
  imageKeys: gameImageKeys(room.game),
  missingImageKeys,
  expiresAt: room.expiresAt.toISOString(),
});
