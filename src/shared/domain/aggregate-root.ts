import type { DomainEvent } from './domain-event.js';
import { Entity } from './entity.js';

export abstract class AggregateRoot<Props> extends Entity<Props> {
  private events: DomainEvent[] = [];

  protected addDomainEvent(event: DomainEvent): void {
    this.events.push(event);
  }

  /** Entrega os eventos pendentes e limpa a lista. Chame só após o commit. */
  pullDomainEvents(): DomainEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }
}
