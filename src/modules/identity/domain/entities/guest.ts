import { Entity } from '../../../../shared/domain/entity.js';
import { UniqueEntityId } from '../../../../shared/domain/unique-entity-id.js';

export interface GuestProps {
  readonly name: string;
  readonly createdAt: Date;
}

export class Guest extends Entity<GuestProps> {
  static create(name: string, now: Date): Guest {
    return new Guest({ name, createdAt: now });
  }

  static restore(props: GuestProps, id: UniqueEntityId): Guest {
    return new Guest(props, id);
  }

  get name(): string {
    return this.props.name;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }
}
