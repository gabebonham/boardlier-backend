import { AggregateRoot } from '../../../../shared/domain/aggregate-root.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';

export interface ChatReadMarkerProps {
  readonly matchId: string;
  readonly seatNumber: number;
  lastReadNumber: number;
}

export class ChatReadMarker extends AggregateRoot<ChatReadMarkerProps> {
  static create(matchId: string, seatNumber: number): ChatReadMarker {
    return new ChatReadMarker({ matchId, seatNumber, lastReadNumber: 0 });
  }

  static restore(
    props: ChatReadMarkerProps,
    id: UniqueEntityId,
  ): ChatReadMarker {
    return new ChatReadMarker(props, id);
  }

  get matchId(): string {
    return this.props.matchId;
  }
  get seatNumber(): number {
    return this.props.seatNumber;
  }
  get lastReadNumber(): number {
    return this.props.lastReadNumber;
  }

  /** Nunca diminui (RT-012). */
  advanceTo(number: number): void {
    this.props.lastReadNumber = Math.max(this.props.lastReadNumber, number);
  }
}
