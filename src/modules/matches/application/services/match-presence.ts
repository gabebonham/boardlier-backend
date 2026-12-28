import { Injectable } from '@nestjs/common';

interface PresenceEntry {
  readonly connections: Map<string, number>;
  /** Quando cada assento ficou sem conexão. */
  readonly absentSince: Map<number, number>;
  /** Vale para quem ainda não entrou, inclusive depois de reiniciar. */
  readonly trackedSince: number;
}

/** Quem está conectado em cada partida. Fica só em memória. */
@Injectable()
export class MatchPresence {
  private readonly matches = new Map<string, PresenceEntry>();
  private readonly matchByConnection = new Map<string, string>();

  connect(
    connectionId: string,
    matchId: string,
    seatNumber: number,
    now: Date,
  ): void {
    let entry = this.matches.get(matchId);
    if (!entry) {
      entry = {
        connections: new Map(),
        absentSince: new Map(),
        trackedSince: now.getTime(),
      };
      this.matches.set(matchId, entry);
    }
    entry.connections.set(connectionId, seatNumber);
    entry.absentSince.delete(seatNumber);
    this.matchByConnection.set(connectionId, matchId);
  }

  /** Devolve a partida que a conexão deixou, se havia uma. */
  disconnect(connectionId: string, now: Date): string | null {
    const matchId = this.matchByConnection.get(connectionId);
    const entry = matchId && this.matches.get(matchId);
    if (!matchId || !entry) return null;

    this.matchByConnection.delete(connectionId);
    const seatNumber = entry.connections.get(connectionId);
    entry.connections.delete(connectionId);
    if (entry.connections.size === 0) this.matches.delete(matchId);
    else if (
      seatNumber !== undefined &&
      !this.connectedSeats(matchId).has(seatNumber)
    ) {
      entry.absentSince.set(seatNumber, now.getTime());
    }
    return matchId;
  }

  matchOf(connectionId: string): string | null {
    return this.matchByConnection.get(connectionId) ?? null;
  }

  connectedSeats(matchId: string): ReadonlySet<number> {
    return new Set(this.matches.get(matchId)?.connections.values());
  }

  /** Partidas com alguém conectado. */
  activeMatchIds(): readonly string[] {
    return [...this.matches.keys()];
  }

  isAbsentFor(
    matchId: string,
    seatNumber: number,
    durationMs: number,
    now: Date,
  ): boolean {
    const entry = this.matches.get(matchId);
    if (!entry || this.connectedSeats(matchId).has(seatNumber)) return false;
    const since = entry.absentSince.get(seatNumber) ?? entry.trackedSince;
    return now.getTime() - since >= durationMs;
  }
}
