export const RANDOMNESS = Symbol('RANDOMNESS');

/** Todo sorteio do domínio passa por aqui. */
export interface Randomness {
  /** Inteiro de 0 até `max - 1`. */
  int(max: number): number;
  id(): string;
}

export function shuffle<T>(items: readonly T[], random: Randomness): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = random.int(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
