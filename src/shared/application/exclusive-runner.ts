export const EXCLUSIVE_RUNNER = Symbol('EXCLUSIVE_RUNNER');

/** Agenda algo para depois de a transação ser confirmada. */
export type AfterCommit = (work: () => void | Promise<void>) => void;

export interface ExclusiveRunner {
  /**
   * Executa uma tarefa por vez para cada chave, em todas as instâncias, numa
   * transação só. O que foi agendado com `afterCommit` roda em seguida, ainda
   * antes da próxima tarefa desta instância. Não aninhe chamadas.
   */
  runExclusive<T>(
    key: string,
    task: (afterCommit: AfterCommit) => Promise<T>,
  ): Promise<T>;
}
