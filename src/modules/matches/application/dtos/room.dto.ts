import type {
  CardDefinition,
  GameDefinition,
} from '../../domain/entities/game-definition.js';
import type { RoomStatus } from '../../domain/entities/room.js';

/** Campos que o contrato marca como opcionais e podem faltar no pedido. */
type Loose<T, K extends keyof T> = Omit<T, K> & {
  readonly [P in K]?: T[P] | null;
};

export type CardData = Loose<CardDefinition, 'suit' | 'text'>;

export type GameData = Omit<
  Loose<
    GameDefinition,
    | 'boardColumns'
    | 'boardRows'
    | 'diceCount'
    | 'diceSides'
    | 'timerSeconds'
    | 'winCondition'
    | 'lossCondition'
  >,
  'cards'
> & { readonly cards: readonly CardData[] };

export interface CreateRoomInput {
  readonly game: GameData;
  readonly isFirstPlayerRandom: boolean;
}

export interface SeatOutput {
  readonly number: number;
  readonly name: string;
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
  readonly expiresAt: string;
}
