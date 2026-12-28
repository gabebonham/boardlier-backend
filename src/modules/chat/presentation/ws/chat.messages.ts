import {
  IntField,
  TrimmedField,
  UuidField,
} from '../../../../shared/presentation/http/fields.js';

const optional = true;

export class SendChatMessageMessage {
  @UuidField()
  readonly cid: string;

  @IntField({ optional })
  readonly targetSeatNumber?: number | null;

  @TrimmedField({ min: 1, max: 500 })
  readonly text: string;
}

export class ChatHistoryMessage {
  @IntField({ optional })
  readonly afterNumber?: number | null;

  @IntField({ optional })
  readonly beforeNumber?: number | null;

  @IntField({ min: 1, max: 1_000_000, optional })
  readonly page?: number | null;

  @IntField({ min: 1, max: 100, optional })
  readonly limit?: number | null;
}

export class MarkChatAsReadMessage {
  @IntField()
  readonly lastReadNumber: number;
}
