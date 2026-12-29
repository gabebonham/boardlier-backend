import { MemoryPresenceStore } from './memory-presence-store.js';

const at = (seconds: number) => new Date(seconds * 1000);
const connection = (connectionId: string, seatNumber: number) => ({
  connectionId,
  seatNumber,
  matchId: 'm',
});

describe('MemoryPresenceStore', () => {
  it('assento com dois aparelhos só cai quando os dois saem', async () => {
    const store = new MemoryPresenceStore();
    const [a1, a2, b] = [
      connection('a1', 1),
      connection('a2', 1),
      connection('b', 2),
    ];
    await store.keep([a1, a2, b], at(0));
    await store.release(a1, 0, at(10));
    expect((await store.read('m', at(10))).connectedSeats).toEqual(
      new Set([1, 2]),
    );
    await store.release(a2, 5_000, at(20));
    expect((await store.read('m', at(24))).connectedSeats.has(1)).toBe(true);
    const after = await store.read('m', at(25));
    expect(after.connectedSeats).toEqual(new Set([2]));
    expect(after.lastSeenAt.get(1)).toBe(20_000);
  });

  it('conexão sem renovação vence, e partida vazia recomeça', async () => {
    const store = new MemoryPresenceStore();
    await store.keep([connection('a', 1)], at(0));
    expect((await store.read('m', at(30))).connectedSeats.size).toBe(0);
    await store.keep([connection('b', 2)], at(100));
    const snapshot = await store.read('m', at(100));
    expect(snapshot.trackedSince).toBe(100_000);
    expect(snapshot.lastSeenAt.has(1)).toBe(false);
  });
});
