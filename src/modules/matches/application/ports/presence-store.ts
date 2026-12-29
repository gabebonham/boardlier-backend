export const PRESENCE_STORE = Symbol('PRESENCE_STORE');

export interface SeatConnection {
  readonly connectionId: string;
  readonly matchId: string;
  readonly seatNumber: number;
}

export interface PresenceSnapshot {
  readonly connectedSeats: ReadonlySet<number>;
  /** Última vez, em ms, em que cada assento esteve conectado. */
  readonly lastSeenAt: ReadonlyMap<number, number>;
  /** Desde quando há alguém na partida. Vale para quem ainda não entrou. */
  readonly trackedSince: number;
}

/**
 * Quem está conectado, somando todas as instâncias. Cada conexão vence sozinha:
 * se uma instância morre, os assentos dela aparecem como desconectados.
 */
export interface PresenceStore {
  /** Registra ou renova. Partida vazia recomeça a contagem de ausência. */
  keep(connections: readonly SeatConnection[], now: Date): Promise<void>;
  /** Com `graceMs`, a conexão ainda vale por esse tempo. */
  release(
    connection: SeatConnection,
    graceMs: number,
    now: Date,
  ): Promise<void>;
  read(matchId: string, now: Date): Promise<PresenceSnapshot>;
}

/** Aguenta duas renovações perdidas. */
export const CONNECTION_TTL_MS = 30_000;
