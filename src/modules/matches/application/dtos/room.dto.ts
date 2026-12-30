import type {
  CardDefinition,
  GameDefinition,
  PieceDefinition,
} from '../../domain/entities/game-definition.js';
import type { ImageType } from '../../domain/entities/room-image.js';
import type { RoomStatus } from '../../domain/entities/room.js';

/** Campos que o contrato marca como opcionais e podem faltar no pedido. */
type Loose<T, K extends keyof T> = Omit<T, K> & {
  readonly [P in K]?: T[P] | null;
};

export type CardData = Loose<CardDefinition, 'suit' | 'text' | 'imageKey'>;
export type PieceData = Loose<PieceDefinition, 'imageKey'>;

export type GameData = Omit<
  Loose<
    GameDefinition,
    | 'boardColumns'
    | 'boardRows'
    | 'boardImageKey'
    | 'boardImageRatio'
    | 'diceCount'
    | 'diceSides'
    | 'timerSeconds'
    | 'winCondition'
    | 'lossCondition'
  >,
  'cards' | 'pieces'
> & {
  readonly cards: readonly CardData[];
  readonly pieces: readonly PieceData[];
};

export interface CreateRoomInput {
  readonly game: GameData;
  readonly isFirstPlayerRandom: boolean;
}

export interface SeatOutput {
  readonly number: number;
  readonly name: string;
}

export interface RoomImageOutput {
  readonly type: ImageType;
  readonly content: Uint8Array;
}

export interface RoomOutput {
  readonly id: string;
  readonly code: string;
  readonly status: RoomStatus;
  readonly gameName: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly hostSeatNumber: number;
  readonly mySeatNumber: number | null;
  readonly matchId: string | null;
  readonly seats: readonly SeatOutput[];
  /** Imagens do jogo, para baixar na espera. */
  readonly imageKeys: readonly string[];
  /** As que o anfitrião ainda não enviou. Só na espera. */
  readonly missingImageKeys: readonly string[];
  readonly expiresAt: string;
}
