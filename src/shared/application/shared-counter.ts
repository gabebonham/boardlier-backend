export const SHARED_COUNTER = Symbol('SHARED_COUNTER');

/** Conta ocorrências por chave em janelas fixas, somando todas as instâncias. */
export interface SharedCounter {
  add(key: string, windowMs: number): Promise<number>;
  count(key: string): Promise<number>;
}
