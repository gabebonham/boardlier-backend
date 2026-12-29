import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type { MatchPresenceOutput } from '../src/modules/matches/application/dtos/match.dto.js';
import { CLUSTER_BUS } from '../src/shared/application/cluster-bus.js';
import type { ClusterBus } from '../src/shared/application/cluster-bus.js';
import { TestApp, until, wait, type Player } from './support/app.js';

const seatsSeenBy = (player: Player) =>
  player.all<MatchPresenceOutput>('match:presence').at(-1)
    ?.connectedSeatNumbers;

describe('Várias instâncias', () => {
  let app: TestApp;
  beforeEach(async () => {
    app = await TestApp.start(2);
  });
  afterEach(() => app.stop());

  it('nada privado passa pelo Redis nem fica nele', async () => {
    const spy = new Redis(process.env.TEST_REDIS_URL!);
    const reader = spy.duplicate();
    const seen: string[] = [];
    spy.on('pmessage', (_pattern, _channel, message: string) => {
      seen.push(message);
    });
    await spy.psubscribe('*');

    const { players } = await app.match(3, { hasTurns: false });
    const [ana, bia, caio] = players;
    await ana.act('field', { fieldKey: 'goal', value: 'objetivo-secreto' });
    await ana.act('draw');
    await ana.act('play', {
      cardId: ana.view.players[0].hand![0].cardId,
      isFaceDown: true,
    });
    await ana.say('psiu', 2);
    await until(() => bia.all('chat:message').length === 1);
    await until(() => caio.view.seq === 3);

    const stored: string[] = [];
    for (const key of await reader.keys('boardlier:*')) {
      stored.push(key, (await reader.dump(key)) ?? '');
    }
    const everything = [...seen, ...stored].join('\n');
    expect(seen.length).toBeGreaterThan(0);
    for (const secret of ['objetivo-secreto', 'psiu', 'card-']) {
      expect(everything).not.toContain(secret);
    }
    expect(JSON.stringify(caio.received)).not.toContain('psiu');
    spy.disconnect();
    reader.disconnect();
  });

  it('quem cai de repente tem 5 s para voltar antes de aparecer fora', async () => {
    const { players, matchId } = await app.match(2);
    const [ana, bia] = players;
    const before = ana.all('match:presence').length;
    bia.socket!.io.engine.close();
    await wait(500);
    await bia.join(matchId);
    await wait(5_500);
    const seen = ana.all<MatchPresenceOutput>('match:presence').slice(before);
    expect(seen.every((p) => p.connectedSeatNumbers.length === 2)).toBe(true);

    bia.socket!.io.engine.close();
    await wait(1_000);
    expect(seatsSeenBy(ana)).toEqual([1, 2]);
    await until(() => seatsSeenBy(ana)?.length === 1, 8_000);
  });

  it('instância que morre sem avisar: os assentos dela vencem', async () => {
    const { players } = await app.match(2);
    const [ana, bia] = players;
    // Fora da lista, ela deixa de renovar, mas a conexão de Bia continua.
    const [dead] = app.instances.splice(1, 1);
    await until(() => seatsSeenBy(ana)?.length === 2);
    await app.advance(40);
    await until(() => seatsSeenBy(ana)?.length === 1);
    bia.leave();
    await dead.close();
  });

  it('aviso perdido no Redis é recuperado pelo batimento', async () => {
    const { players } = await app.match(2);
    const [ana, bia] = players;
    const bus = app.nest.get<ClusterBus>(CLUSTER_BUS, { strict: false });
    const original = bus.publish.bind(bus);
    bus.publish = () => Promise.resolve();
    await ana.act('roll');
    await wait(200);
    expect(bia.view.seq).toBe(0);
    bus.publish = original;
    await app.advance(10);
    await until(() => bia.view.seq === 1);
  });

  it('o mesmo cid nas duas instâncias gera uma jogada só', async () => {
    const { players, matchId } = await app.match(2, { hasTurns: false });
    const [ana, bia] = players;
    const other = await app.guest('sobra');
    // O mesmo token, com um aparelho em cada instância.
    Object.assign(other, { token: ana.token, index: 1 });
    await other.join(matchId);
    const cid = randomUUID();
    const acks = await Promise.all([
      ana.act('roll', {}, cid),
      other.act('roll', {}, cid),
    ]);
    expect(acks).toEqual(Array(2).fill({ ok: true, seq: 1 }));
    await until(() => [ana, bia, other].every((p) => p.view.seq === 1));
  });

  it('sem Redis no meio da partida, a jogada ainda vale', async () => {
    const { players } = await app.match(2);
    const admin = new Redis(process.env.TEST_REDIS_URL!);
    await admin.client('PAUSE', 1_500);
    expect(await players[0].act('roll')).toEqual({ ok: true, seq: 1 });
    admin.disconnect();
    await wait(1_600);
    await app.advance(10);
    await until(() => players[1].view.seq === 1);
  });
});
