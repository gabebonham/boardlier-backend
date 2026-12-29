import { randomUUID } from 'node:crypto';
import type {
  ChatMessageOutput,
  ChatState,
} from '../src/modules/chat/application/dtos/chat.dto.js';
import { TestApp, until, wait, type Player } from './support/app.js';

describe.each([1, 2])('Chat com %i instância(s)', (count) => {
  let app: TestApp;
  beforeAll(async () => {
    app = await TestApp.start(count);
  });
  afterAll(() => app.stop());

  const texts = (player: Player) =>
    player.all<ChatMessageOutput>('chat:message').map(({ text }) => text);

  it('pública vai a todos, fora da vez, sem mudar o seq; cid não repete', async () => {
    const { players } = await app.match(3);
    const [ana, bia, caio] = players;
    const cid = randomUUID();
    const first = await bia.say('  oi, gente ', undefined, cid);
    expect(first).toEqual({ ok: true, number: expect.any(Number) as number });
    expect(await bia.say('oi, gente', undefined, cid)).toEqual(first);
    await until(() => [ana, bia, caio].every((p) => texts(p).length === 1));
    await wait(50);
    expect(texts(ana)).toEqual(['oi, gente']);
    expect(ana.view.seq).toBe(0);
    expect(await ana.act('roll')).toEqual({ ok: true, seq: 1 });
  });

  it('RT-007: privada só chega aos dois, inclusive no histórico e nas não lidas', async () => {
    const { players, matchId } = await app.match(3);
    const [ana, bia, caio] = players;
    await ana.say('psiu', 2);
    await ana.say('para todos');
    await until(() =>
      [ana, bia, caio].every((p) => texts(p).includes('para todos')),
    );
    expect(texts(bia)).toEqual(['psiu', 'para todos']);
    expect(JSON.stringify(caio.received)).not.toContain('psiu');

    const history = await caio.send('chat:history', {});
    expect(history).toMatchObject({ ok: true, total: 1 });
    expect(JSON.stringify(history)).not.toContain('psiu');

    const unread: number[] = [];
    for (const player of players) {
      player.leave();
      await player.join(matchId);
      await until(() => player.all('chat:state').length === 2);
      unread.push(player.all<ChatState>('chat:state').at(-1)!.unreadCount);
    }
    expect(unread).toEqual([0, 2, 1]);
  });

  it('RT-012: marcar como lido nunca diminui nem passa da última', async () => {
    const { players, matchId } = await app.match(2);
    const [ana, bia] = players;
    const { number } = await ana.say('um');
    await bia.send('chat:read', { lastReadNumber: 2_000_000_000 });
    await bia.send('chat:read', { lastReadNumber: 0 });
    const unread = async () => {
      bia.leave();
      const count = bia.all('chat:state').length;
      await bia.join(matchId);
      await until(() => bia.all('chat:state').length > count);
      return bia.all<ChatState>('chat:state').at(-1)!.unreadCount;
    };
    expect(await unread()).toBe(0);
    await ana.say('dois');
    expect(await unread()).toBe(1);
    expect(number).toBeGreaterThan(0);
  });

  it('histórico: páginas, antigas e só o que faltou, em ordem', async () => {
    const { players } = await app.match(2);
    const [ana, bia] = players;
    const numbers: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const { number } = await (i % 2 ? ana : bia).say(`m${i}`);
      numbers.push(number!);
    }
    const read = async (payload: object) =>
      (await ana.send('chat:history', payload)).items!.map(({ text }) => text);
    expect(await read({ limit: 3 })).toEqual(['m5', 'm6', 'm7']);
    expect(await read({ limit: 3, page: 2 })).toEqual(['m2', 'm3', 'm4']);
    expect(await read({ beforeNumber: numbers[2] })).toEqual(['m0', 'm1']);
    expect(await read({ afterNumber: numbers[5] })).toEqual(['m6', 'm7']);
    expect(await ana.send('chat:history', { limit: 101 })).toMatchObject({
      code: 'InvalidPayload',
    });
  });

  it('BR-014, BR-015, BR-017, BR-025, BR-026 e BR-027', async () => {
    const { players } = await app.match(3);
    const [ana, bia, caio] = players;
    await caio.act('exit');
    expect(await caio.say('oi')).toMatchObject({ code: 'PlayerOut' });
    expect(await caio.send('chat:history', {})).toMatchObject({ ok: true });
    expect(await ana.say('oi', 3)).toMatchObject({ code: 'InvalidTarget' });
    for (let i = 0; i < 5; i += 1) await ana.say(`${i}`);
    expect(await ana.say('demais')).toMatchObject({ code: 'TooFast' });
    await bia.act('exit');
    expect(await bia.say('fim')).toMatchObject({ code: 'MatchFinished' });

    const noPrivate = await app.match(2, { allowsPrivateMessages: false });
    expect(await noPrivate.players[0].say('oi', 2)).toMatchObject({
      code: 'PrivateOff',
    });
    for (const off of [
      { hasChat: false },
      { mainInstrument: 'COMMUNICATION' as const },
    ]) {
      const { players: others } = await app.match(2, off);
      expect(await others[0].say('oi')).toMatchObject({ code: 'ChatOff' });
      expect(await others[0].send('chat:history', {})).toMatchObject({
        code: 'ChatOff',
      });
      expect(others[0].all('chat:state')).toEqual([]);
    }
  });
});
