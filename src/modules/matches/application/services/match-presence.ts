import { Inject, Injectable } from '@nestjs/common';
import { PRESENCE_STORE } from '../ports/presence-store.js';
import type { PresenceStore, SeatConnection } from '../ports/presence-store.js';

/**
 * As conexões desta instância e, pelo `PresenceStore`, as de todas. Se o store
 * falha, valem as daqui: o jogo não para por causa da presença.
 */
@Injectable()
export class MatchPresence {
  private readonly local = new Map<string, SeatConnection>();
  /** Partidas em que a última leitura viu alguém em outra instância. */
  private readonly shared = new Set<string>();

  constructor(@Inject(PRESENCE_STORE) private readonly store: PresenceStore) {}

  async connect(connection: SeatConnection, now: Date): Promise<void> {
    this.local.set(connection.connectionId, connection);
    await this.attempt(this.store.keep([connection], now));
  }

  /** Devolve a partida que a conexão deixou, se havia uma. */
  async disconnect(
    connectionId: string,
    graceMs: number,
    now: Date,
  ): Promise<string | null> {
    const connection = this.local.get(connectionId);
    if (!connection) return null;
    this.local.delete(connectionId);
    if (this.localSeats(connection.matchId).size === 0) {
      this.shared.delete(connection.matchId);
    }
    await this.attempt(this.store.release(connection, graceMs, now));
    return connection.matchId;
  }

  async renew(now: Date): Promise<void> {
    await this.attempt(this.store.keep([...this.local.values()], now));
  }

  matchOf(connectionId: string): string | null {
    return this.local.get(connectionId)?.matchId ?? null;
  }

  localSeats(matchId: string): ReadonlySet<number> {
    return new Set(
      [...this.local.values()]
        .filter((connection) => connection.matchId === matchId)
        .map((connection) => connection.seatNumber),
    );
  }

  localMatchIds(): ReadonlySet<string> {
    return new Set([...this.local.values()].map(({ matchId }) => matchId));
  }

  /** Lembra se há alguém fora daqui, para o arraste não consultar o store. */
  noteSeats(matchId: string, connectedSeats: Iterable<number>): void {
    const local = this.localSeats(matchId);
    const hasOthers = [...connectedSeats].some((seat) => !local.has(seat));
    if (hasOthers && local.size > 0) this.shared.add(matchId);
    else this.shared.delete(matchId);
  }

  mayHaveOtherInstances(matchId: string): boolean {
    return this.shared.has(matchId);
  }

  async connectedSeats(
    matchId: string,
    now: Date,
  ): Promise<ReadonlySet<number>> {
    const local = this.localSeats(matchId);
    try {
      const { connectedSeats } = await this.store.read(matchId, now);
      this.noteSeats(matchId, connectedSeats);
      return new Set([...connectedSeats, ...local]);
    } catch {
      return local;
    }
  }

  async isAbsentFor(
    matchId: string,
    seatNumber: number,
    durationMs: number,
    now: Date,
  ): Promise<boolean> {
    if (this.localSeats(matchId).has(seatNumber)) return false;
    try {
      const { connectedSeats, lastSeenAt, trackedSince } =
        await this.store.read(matchId, now);
      if (connectedSeats.has(seatNumber)) return false;
      const since = lastSeenAt.get(seatNumber) ?? trackedSince;
      return now.getTime() - since >= durationMs;
    } catch {
      // Sem saber quem está nas outras instâncias, ninguém perde o cargo.
      return false;
    }
  }

  private async attempt(work: Promise<void>): Promise<void> {
    try {
      await work;
    } catch {
      // Quem registra a queda é o store. A próxima renovação corrige.
    }
  }
}
