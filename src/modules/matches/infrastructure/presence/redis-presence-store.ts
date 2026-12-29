import type { RedisService } from '../../../../shared/infrastructure/redis/redis.service.js';
import {
  CONNECTION_TTL_MS,
  type PresenceSnapshot,
  type PresenceStore,
  type SeatConnection,
} from '../../application/ports/presence-store.js';

const KEY_TTL_MS = 60 * 60 * 1000;
const TRACKED_SINCE = 'since';

/** Conexões: membro `<assento>:<conexão>`, com o vencimento como nota. */
const keysOf = (matchId: string): [string, string] => [
  `boardlier:presence:${matchId}`,
  `boardlier:last-seen:${matchId}`,
];
const memberOf = ({ connectionId, seatNumber }: SeatConnection) =>
  `${seatNumber}:${connectionId}`;

// Os scripts rodam de uma vez no Redis: duas instâncias não se atropelam.
const KEEP = `
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
  if redis.call('ZCARD', KEYS[1]) == 0 then
    redis.call('DEL', KEYS[2])
    redis.call('HSET', KEYS[2], '${TRACKED_SINCE}', ARGV[1])
  end
  redis.call('ZADD', KEYS[1], ARGV[2], ARGV[3])
  redis.call('HSET', KEYS[2], ARGV[4], ARGV[1])
  redis.call('PEXPIRE', KEYS[1], ${KEY_TTL_MS})
  redis.call('PEXPIRE', KEYS[2], ${KEY_TTL_MS})`;

const RELEASE = `
  if redis.call('ZADD', KEYS[1], 'XX', 'CH', ARGV[2], ARGV[3]) == 1 then
    redis.call('HSET', KEYS[2], ARGV[4], ARGV[1])
  end`;

export class RedisPresenceStore implements PresenceStore {
  constructor(private readonly redis: RedisService) {}

  async keep(connections: readonly SeatConnection[], now: Date): Promise<void> {
    if (connections.length === 0) return;
    const time = now.getTime();
    await this.redis.run(async (client) => {
      const pipeline = client.pipeline();
      for (const connection of connections) {
        pipeline.eval(
          KEEP,
          2,
          ...keysOf(connection.matchId),
          time,
          time + CONNECTION_TTL_MS,
          memberOf(connection),
          connection.seatNumber,
        );
      }
      await pipeline.exec();
    });
  }

  async release(
    connection: SeatConnection,
    graceMs: number,
    now: Date,
  ): Promise<void> {
    const time = now.getTime();
    await this.redis.run((client) =>
      client.eval(
        RELEASE,
        2,
        ...keysOf(connection.matchId),
        time,
        time + graceMs,
        memberOf(connection),
        connection.seatNumber,
      ),
    );
  }

  async read(matchId: string, now: Date): Promise<PresenceSnapshot> {
    const [connections, lastSeen] = keysOf(matchId);
    const time = now.getTime();
    return this.redis.run(async (client) => {
      const [members, seen] = await Promise.all([
        client.zrangebyscore(connections, `(${time}`, '+inf'),
        client.hgetall(lastSeen),
      ]);
      const { [TRACKED_SINCE]: since, ...seats } = seen;
      return {
        connectedSeats: new Set(members.map((member) => parseInt(member, 10))),
        lastSeenAt: new Map(
          Object.entries(seats).map(([seat, at]) => [Number(seat), Number(at)]),
        ),
        trackedSince: Number(since ?? time),
      };
    });
  }
}
