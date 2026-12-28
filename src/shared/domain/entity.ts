import { UniqueEntityId } from './unique-entity-id.js';

export abstract class Entity<Props> {
  protected constructor(
    protected readonly props: Props,
    readonly id: UniqueEntityId = new UniqueEntityId(),
  ) {}

  equals(other: Entity<Props>): boolean {
    return this.id.equals(other.id);
  }
}
