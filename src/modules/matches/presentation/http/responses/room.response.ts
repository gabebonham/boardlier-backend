import {
  DateTimeField,
  EnumField,
  IntField,
  ListField,
  StringField,
  StringListField,
  UuidField,
} from '../../../../../shared/presentation/http/fields.js';
import type { RoomStatus } from '../../../domain/entities/room.js';

export class SeatResponse {
  @IntField({ min: 1, max: 12 })
  readonly number: number;

  @StringField({ max: 20 })
  readonly name: string;
}

export class RoomResponse {
  @UuidField()
  readonly id: string;

  @StringField({ min: 6, max: 6 })
  readonly code: string;

  @EnumField(['WAITING', 'STARTED'])
  readonly status: RoomStatus;

  @StringField({ max: 50 })
  readonly gameName: string;

  @IntField({ min: 2, max: 12 })
  readonly minPlayers: number;

  @IntField({ min: 2, max: 12 })
  readonly maxPlayers: number;

  @IntField({ min: 1, max: 12 })
  readonly hostSeatNumber: number;

  @IntField({ min: 1, max: 12, optional: true })
  readonly mySeatNumber: number | null;

  @UuidField({ optional: true })
  readonly matchId: string | null;

  @ListField(() => SeatResponse, 12)
  readonly seats: SeatResponse[];

  @StringListField()
  readonly imageKeys: string[];

  @StringListField()
  readonly missingImageKeys: string[];

  @DateTimeField()
  readonly expiresAt: string;
}
