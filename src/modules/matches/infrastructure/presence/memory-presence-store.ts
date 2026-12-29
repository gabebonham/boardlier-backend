import {
  CONNECTION_TTL_MS,
  type PresenceSnapshot,
  type PresenceStore,
  type SeatConnection,
} from '../../application/ports/presence-store.js';

interface Entry {
  readonly connections: Map<string, { seatNumber: number; expiresAt: number }>;
  readonly lastSeenAt: Map<number, number>;
  readonly trackedSince: number;
}

/** Para uma instância só, sem Redis. */
export class MemoryPresenceStore implements PresenceStore {
  private readonly matches = new Map<string, Entry>();

  keep(connections: readonly SeatConnection[], now: Date): Promise<void> {
    const time = now.getTime();
    for (const { connectionId, matchId, seatNumber } of connections) {
      let entry = this.liveEntry(matchId, time);
      if (!entry) {
        entry = {
          connections: new Map(),
          lastSeenAt: new Map(),
          trackedSince: time,
        };
        this.matches.set(matchId, entry);
      }
      const expiresAt = time + CONNECTION_TTL_MS;
      entry.connections.set(connectionId, { seatNumber, expiresAt });
      entry.lastSeenAt.set(seatNumber, time);
    }
    return Promise.resolve();
  }

  release(
    { connectionId, matchId, seatNumber }: SeatConnection,
    graceMs: number,
    now: Date,
  ): Promise<void> {
    const time = now.getTime();
    const entry = this.liveEntry(matchId, time);
    if (entry?.connections.has(connectionId)) {
      const expiresAt = time + graceMs;
      entry.connections.set(connectionId, { seatNumber, expiresAt });
      entry.lastSeenAt.set(seatNumber, time);
      this.liveEntry(matchId, time);
    }
    return Promise.resolve();
  }

  read(matchId: string, now: Date): Promise<PresenceSnapshot> {
    const time = now.getTime();
    const entry = this.liveEntry(matchId, time);
    const connected = [...(entry?.connections.values() ?? [])];
    return Promise.resolve({
      connectedSeats: new Set(connected.map(({ seatNumber }) => seatNumber)),
      lastSeenAt: new Map(entry?.lastSeenAt),
      trackedSince: entry?.trackedSince ?? time,
    });
  }

  /** Tira as conexões vencidas e, se não sobrou nenhuma, a partida. */
  private liveEntry(matchId: string, time: number): Entry | null {
    const entry = this.matches.get(matchId);
    if (!entry) return null;
    for (const [id, { expiresAt }] of entry.connections) {
      if (expiresAt <= time) entry.connections.delete(id);
    }
    if (entry.connections.size > 0) return entry;
    this.matches.delete(matchId);
    return null;
  }
}
