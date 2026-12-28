import { IsDefined } from 'class-validator';
import {
  BooleanField,
  EnumField,
  IntField,
  NumberField,
  ObjectField,
  StringField,
  UuidField,
} from '../../../../shared/presentation/http/fields.js';
import {
  ACTION_TYPES,
  GROUP_RESULTS,
  type ActionType,
  type GroupResult,
} from '../../domain/entities/match-state.js';

const optional = true;

export class JoinMatchMessage {
  @UuidField()
  readonly matchId: string;
}

export class MatchActionDataMessage {
  @IntField({ min: 1, optional })
  readonly count?: number | null;

  @UuidField({ optional })
  readonly cardId?: string | null;

  @BooleanField({ optional })
  readonly isFaceDown?: boolean | null;

  @BooleanField({ optional })
  readonly includesDiscard?: boolean | null;

  @UuidField({ optional })
  readonly pieceId?: string | null;

  @StringField({ max: 64, optional })
  readonly pieceKey?: string | null;

  @NumberField({ min: 0, max: 100, optional })
  readonly x?: number | null;

  @NumberField({ min: 0, max: 100, optional })
  readonly y?: number | null;

  @IntField({ optional })
  readonly targetSeatNumber?: number | null;

  @StringField({ max: 64, optional })
  readonly fieldKey?: string | null;

  @StringField({ max: 200, optional })
  readonly value?: string | null;

  @StringField({ min: 1, max: 500, optional })
  readonly text?: string | null;

  @EnumField(GROUP_RESULTS, { optional })
  readonly result?: GroupResult | null;
}

/** Quais campos cada tipo exige: `match-engine.ts`. */
export class MatchActionMessage {
  @UuidField()
  readonly cid: string;

  @EnumField(ACTION_TYPES)
  readonly type: ActionType;

  @IsDefined()
  @ObjectField(() => MatchActionDataMessage)
  readonly data: MatchActionDataMessage;
}

export class DragPieceMessage {
  @UuidField()
  readonly pieceId: string;

  @NumberField({ min: 0, max: 100 })
  readonly x: number;

  @NumberField({ min: 0, max: 100 })
  readonly y: number;
}

export class UndoActionMessage {
  @UuidField()
  readonly cid: string;
}
