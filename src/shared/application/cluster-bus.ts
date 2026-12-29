export const CLUSTER_BUS = Symbol('CLUSTER_BUS');

/**
 * Avisa as outras instâncias do servidor. Pode perder avisos: quem usa precisa
 * se recuperar sozinho. Nada privado passa por aqui, só o id do que mudou.
 */
export interface ClusterBus {
  publish(topic: string, payload: object): Promise<void>;
  /** Não recebe os avisos da própria instância. */
  subscribe<T extends object>(
    topic: string,
    listener: (payload: T) => void,
  ): void;
}
