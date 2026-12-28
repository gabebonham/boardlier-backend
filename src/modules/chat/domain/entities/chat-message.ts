import { AggregateRoot } from '../../../../shared/domain/aggregate-root.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';

export interface ChatMessageProps {
  /** Dado pelo banco ao gravar. Dá a ordem. */
  readonly number: number;
  readonly matchId: string;
  readonly seatNumber: number;
  readonly targetSeatNumber: number | null;
  readonly cid: string;
  readonly text: string;
  readonly createdAt: Date;
}

export type NewChatMessage = Omit<ChatMessageProps, 'number'>;

export class ChatMessage extends AggregateRoot<ChatMessageProps> {
  static restore(props: ChatMessageProps, id: UniqueEntityId): ChatMessage {
    return new ChatMessage(props, id);
  }

  get number(): number {
    return this.props.number;
  }
  get matchId(): string {
    return this.props.matchId;
  }
  get seatNumber(): number {
    return this.props.seatNumber;
  }
  get targetSeatNumber(): number | null {
    return this.props.targetSeatNumber;
  }
  get cid(): string {
    return this.props.cid;
  }
  get text(): string {
    return this.props.text;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
}
