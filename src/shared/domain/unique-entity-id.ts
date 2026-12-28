export class UniqueEntityId {
  constructor(readonly value: string = globalThis.crypto.randomUUID()) {}

  equals(other: UniqueEntityId): boolean {
    return this.value === other.value;
  }
}
