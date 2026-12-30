import { applyDecorators } from '@nestjs/common';
import { Matches } from 'class-validator';
import {
  BooleanField,
  EnumField,
  IntField,
  ListField,
  NumberField,
  StringField,
  TrimmedField,
} from '../../../../../shared/presentation/http/fields.js';
import {
  GAME_MODES,
  LOSS_CONDITIONS,
  MAIN_INSTRUMENTS,
  PIECE_SHAPES,
  WIN_CONDITIONS,
  type GameMode,
  type LossCondition,
  type MainInstrument,
  type PieceShape,
  type WinCondition,
} from '../../../domain/entities/game-definition.js';

const optional = true;

/** Tamanhos de texto e de lista sem limite no contrato vêm da NF-002. */
const KEY = { min: 1, max: 64 };

/** Vira nome de arquivo e parte do endereço, por isso só letras e números. */
const ImageKeyField = () =>
  applyDecorators(StringField({ ...KEY, optional }), Matches(/^[\w-]+$/));

export class CardDataDto {
  @StringField(KEY)
  readonly key: string;

  @StringField({ max: 100 })
  readonly name: string;

  @StringField({ max: 50, optional })
  readonly suit?: string | null;

  @StringField({ max: 1000, optional })
  readonly text?: string | null;

  @StringField({ max: 32 })
  readonly color: string;

  @IntField({ min: 1, max: 99 })
  readonly quantity: number;

  @ImageKeyField()
  readonly imageKey?: string | null;
}

export class PieceDataDto {
  @StringField(KEY)
  readonly key: string;

  @StringField({ max: 100 })
  readonly name: string;

  @EnumField(PIECE_SHAPES)
  readonly shape: PieceShape;

  @StringField({ max: 32 })
  readonly color: string;

  @IntField({ min: 0, max: 99 })
  readonly quantity: number;

  @IntField({ min: 2, max: 30 })
  readonly sizePercent: number;

  @ImageKeyField()
  readonly imageKey?: string | null;
}

export class PlayerFieldDataDto {
  @StringField(KEY)
  readonly key: string;

  @TrimmedField({ min: 1, max: 24 })
  readonly name: string;

  @BooleanField()
  readonly isNumeric: boolean;

  @BooleanField()
  readonly isPublic: boolean;

  @StringField({ max: 200 })
  readonly initialValue: string;
}

export class StartingPieceDataDto {
  @StringField(KEY)
  readonly pieceKey: string;

  @NumberField({ min: 0, max: 100 })
  readonly x: number;

  @NumberField({ min: 0, max: 100 })
  readonly y: number;

  @IntField({ min: 0, max: 359 })
  readonly rotation: number;
}

export class GameDataDto {
  @TrimmedField({ min: 1, max: 50 })
  readonly name: string;

  @IntField({ min: 2, max: 12 })
  readonly minPlayers: number;

  @IntField({ min: 2, max: 12 })
  readonly maxPlayers: number;

  @EnumField(MAIN_INSTRUMENTS)
  readonly mainInstrument: MainInstrument;

  @BooleanField()
  readonly hasPieces: boolean;

  @BooleanField()
  readonly hasCards: boolean;

  @BooleanField()
  readonly hasDice: boolean;

  @BooleanField()
  readonly hasTimer: boolean;

  @BooleanField()
  readonly hasChat: boolean;

  @BooleanField()
  readonly allowsPrivateMessages: boolean;

  @IntField({ min: 2, max: 30, optional })
  readonly boardColumns?: number | null;

  @IntField({ min: 2, max: 30, optional })
  readonly boardRows?: number | null;

  @ImageKeyField()
  readonly boardImageKey?: string | null;

  @NumberField({ min: 0.05, max: 20, optional })
  readonly boardImageRatio?: number | null;

  @IntField({ min: 1, max: 10, optional })
  readonly diceCount?: number | null;

  @IntField({ min: 2, max: 100, optional })
  readonly diceSides?: number | null;

  @IntField({ min: 10, max: 600, optional })
  readonly timerSeconds?: number | null;

  @BooleanField()
  readonly hasTurns: boolean;

  @EnumField(GAME_MODES)
  readonly mode: GameMode;

  @EnumField(WIN_CONDITIONS, { optional })
  readonly winCondition?: WinCondition | null;

  @EnumField(LOSS_CONDITIONS, { optional })
  readonly lossCondition?: LossCondition | null;

  @IntField({ min: 0, max: 30 })
  readonly initialHandSize: number;

  @BooleanField()
  readonly isHandPublic: boolean;

  /** Acima de 500, quem recusa é a BR-010. */
  @ListField(() => CardDataDto, 1000)
  readonly cards: CardDataDto[];

  @ListField(() => PieceDataDto, 200)
  readonly pieces: PieceDataDto[];

  @ListField(() => PlayerFieldDataDto, 50)
  readonly playerFields: PlayerFieldDataDto[];

  @ListField(() => StartingPieceDataDto, 500)
  readonly startingPieces: StartingPieceDataDto[];
}
