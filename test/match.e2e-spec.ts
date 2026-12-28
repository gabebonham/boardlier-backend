import { randomUUID } from 'node:crypto';
import type { MatchPresenceOutput } from '../src/modules/matches/application/dtos/match.dto.js';
import { RoomsService } from '../src/modules/matches/application/services/rooms.service.js';
import { PrismaService } from '../src/shared/infrastructure/database/prisma.service.js';
import { TestApp, until, wait } from './support/app.js';

describe('Partida', () => {
  let app: TestApp;
  beforeEach(async () => {
    app = await TestApp.start();
  });
  afterEach(() => app.stop());

  const presence = (player: { all<T>(event: string): T[] }) =>
    player.all<MatchPresenceOutput>('match:presence').at(-1);

  it('recusa conexão sem token e quem não tem assento', async () => {
    const { matchId } = await app.match(2);
    const stranger = await app.guest('Estranho');
    expect(await stranger.join(matchId)).toEqual({
      ok: false,
      code: 'NotInMatch',
    });
    expect(await stranger.act('draw')).toEqual({
      ok: false,
      code: 'NotInMatch',
    });
    expect(await stranger.join(randomUUID())).toMatchObject({
      code: 'MatchNotFound',
    });
    Object.assign(stranger, { token: 'lixo' });
    stranger.leave();
    await expect(stranger.connect()).rejects.toThrow('Unauthorized');
  });

  it('dois jogadores jogam até o fim, cada um com a própria visão', async () => {
    const { players } = await app.match(2, { winCondition: 'FIRST_OUT_LOSES' });
    const [ana, bia] = players;
    expect(ana.view.players[1]).toMatchObject({ hand: null, handCount: 3 });

    const pieceId = ana.view.pieces[0].pieceId;
    expect(await ana.act('roll')).toEqual({ ok: true, seq: 1 });
    expect(await ana.act('move', { pieceId, x: 50, y: 12.5 })).toEqual({
      ok: true,
      seq: 2,
    });
    expect(await bia.act('draw')).toEqual({ ok: false, code: 'NotYourTurn' });
    await ana.act('pass');
    await bia.act('draw');
    await until(() => ana.view.seq === 4);
    expect(ana.view).toMatchObject({
      currentSeatNumber: 2,
      deckCount: 23,
      pieces: [{ x: 50, y: 12.5 }],
      lastAction: { type: 'draw', count: 1, cardKey: null },
    });
    expect(bia.view.lastAction?.cardKey).toMatch(/^card-/);

    await bia.act('exit');
    await until(() => ana.view.status === 'FINISHED');
    expect(ana.view).toMatchObject({
      loserSeatNumber: 2,
      winnerSeatNumber: null,
    });
    expect(await ana.act('roll')).toMatchObject({ code: 'MatchFinished' });
  });

  it('RT-002: o mesmo cid gera uma jogada só, inclusive em paralelo', async () => {
    const { players, matchId } = await app.match(2);
    const cid = randomUUID();
    const acks = await Promise.all(
      Array.from({ length: 5 }, () => players[0].act('roll', {}, cid)),
    );
    expect(acks).toEqual(Array(5).fill({ ok: true, seq: 1 }));
    const events = await app.nest
      .get(PrismaService, { strict: false })
      .matchEvent.count({ where: { matchId } });
    expect(events).toBe(1);
  });

  it('valida o pedido e não derruba a conexão', async () => {
    const { players } = await app.match(2);
    const [ana] = players;
    const invalid = [
      undefined,
      [],
      'texto',
      { cid: 'x', type: 'draw', data: {} },
      { cid: randomUUID(), type: 'hack', data: {} },
      { cid: randomUUID(), type: 'draw' },
      { cid: randomUUID(), type: 'draw', data: { seatNumber: 2 } },
      { cid: randomUUID(), type: 'play', data: {} },
    ];
    for (const payload of invalid) {
      expect(await ana.send('match:action', payload)).toEqual({
        ok: false,
        code: 'InvalidPayload',
      });
    }
    expect(await ana.act('roll')).toMatchObject({ ok: true });
  });

  it('desfaz pelo socket e guarda undoneSeq', async () => {
    const { players, matchId } = await app.match(2);
    const [ana, bia] = players;
    const before = ana.view.players[0].hand;
    await ana.act('disc', { cardId: before![0].cardId });
    expect(await bia.send('match:undo', { cid: randomUUID() })).toMatchObject({
      code: 'UndoNotAllowed',
    });
    expect(await ana.send('match:undo', { cid: randomUUID() })).toEqual({
      ok: true,
      seq: 2,
    });
    await until(() => ana.view.seq === 2);
    expect(ana.view.players[0].hand).toEqual(before);
    const event = await app.nest
      .get(PrismaService, { strict: false })
      .matchEvent.findUnique({ where: { matchId_seq: { matchId, seq: 2 } } });
    expect(event).toMatchObject({ undoneSeq: 1, type: 'disc' });
  });

  it('RT-009: arraste vai só para os outros, sem gravar e com limite', async () => {
    const { players } = await app.match(2);
    const [ana, bia] = players;
    const pieceId = ana.view.pieces[0].pieceId;
    for (let i = 0; i < 40; i += 1) {
      ana.socket!.emit('match:drag', { pieceId, x: i, y: 0 });
      bia.socket!.emit('match:drag', { pieceId, x: i, y: 0 });
    }
    await until(() => bia.all('match:drag').length >= 15);
    await wait(50);
    expect(bia.all('match:drag').length).toBeLessThan(20);
    expect(bia.all('match:drag')[0]).toEqual({
      seatNumber: 1,
      pieceId,
      x: 0,
      y: 0,
    });
    // Bia está fora da vez: o arraste dela é ignorado.
    expect(ana.all('match:drag')).toEqual([]);
    expect(bia.view.seq).toBe(0);
  });

  it('RT-013: reiniciar o servidor não perde nem repete jogada', async () => {
    const { players, matchId } = await app.match(2);
    const cid = randomUUID();
    await players[0].act('disc', {
      cardId: players[0].view.players[0].hand![0].cardId,
    });
    await players[0].act('roll', {}, cid);
    await until(() => players[0].view.seq === 2 && players[1].view.seq === 2);
    const before = players.map((player) => player.view);
    await app.stop();

    app = await TestApp.start();
    for (const player of players) {
      player.moveTo(app);
      expect(await player.join(matchId)).toMatchObject({ ok: true });
    }
    const withoutTime = (view: object) => ({ ...view, serverTime: null });
    expect(players.map((player) => withoutTime(player.view))).toEqual(
      before.map(withoutTime),
    );
    expect(await players[0].act('roll', {}, cid)).toEqual({ ok: true, seq: 2 });
    expect(await players[0].act('pass')).toEqual({ ok: true, seq: 3 });
    players.forEach((player) => player.leave());
  });

  it('cid antigo, fora da memória, também não se repete', async () => {
    const { players, matchId } = await app.match(2, { hasTurns: false });
    const cid = randomUUID();
    await players[0].act('roll', {}, cid);
    const prisma = app.nest.get(PrismaService, { strict: false });
    await prisma.matchEvent.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({
        matchId,
        seq: i + 2,
        seatNumber: 1,
        type: 'roll' as const,
        turnNumber: 1,
        data: {},
        createdAt: new Date(),
      })),
    });
    await prisma.match.update({ where: { id: matchId }, data: { seq: 121 } });
    players.forEach((player) => player.leave());
    await wait(100);
    await players[0].join(matchId);
    expect(await players[0].act('roll', {}, cid)).toEqual({ ok: true, seq: 1 });
    expect(await players[0].act('roll')).toEqual({ ok: true, seq: 122 });
  });

  it('presença, vez de quem caiu e troca de anfitrião após 2 minutos', async () => {
    const { players, matchId } = await app.match(3);
    const [ana, bia, caio] = players;
    await ana.act('pass');
    bia.leave();
    await until(() => presence(ana)?.connectedSeatNumbers.length === 2);
    expect(await ana.act('pass', { targetSeatNumber: 2 })).toMatchObject({
      ok: true,
    });
    await bia.join(matchId);
    expect(bia.view).toMatchObject({ mySeatNumber: 2, currentSeatNumber: 3 });

    const rooms = app.nest.get(RoomsService, { strict: false });
    const later = (seconds: number) => new Date(Date.now() + seconds * 1000);
    // A-021: sair da partida não tira o cargo.
    await ana.act('exit');
    await rooms.transferAbsentHost(later(600));
    expect(presence(caio)?.hostSeatNumber).toBe(1);

    ana.leave();
    await until(() => presence(caio)?.connectedSeatNumbers.length === 2);
    await rooms.transferAbsentHost(later(110));
    expect(presence(caio)?.hostSeatNumber).toBe(1);
    await rooms.transferAbsentHost(later(125));
    await until(() => presence(caio)?.hostSeatNumber === 2);
    // A-010: quem volta não recupera o cargo.
    await ana.join(matchId);
    expect(presence(ana)?.hostSeatNumber).toBe(2);
  });

  it('anfitrião que saiu ainda remove; em FIRST_OUT o removido vence', async () => {
    const solo = await app.match(3);
    await solo.players[0].act('exit');
    const removed = await app.call(
      'delete',
      `/rooms/${solo.room.code}/seats/2`,
      solo.players[0].token,
    );
    expect(removed.statusCode).toBe(200);
    await until(() => solo.players[2].view.status === 'FINISHED');
    expect(solo.players[2].view.winnerSeatNumber).toBe(3);

    const first = await app.match(2, { winCondition: 'FIRST_OUT' });
    await app.call(
      'delete',
      `/rooms/${first.room.code}/seats/2`,
      first.players[0].token,
    );
    await until(() => first.players[1].view.status === 'FINISHED');
    expect(first.players[1].view.winnerSeatNumber).toBe(2);
  });

  it('NF-009: 12 conexões agindo juntas, seq sem furo nem repetição', async () => {
    const { players, matchId } = await app.match(12, {
      hasTurns: false,
      maxPlayers: 12,
      initialHandSize: 1,
    });
    const acks = await Promise.all(
      players.flatMap((player) =>
        Array.from({ length: 15 }, (_, i) =>
          player.act(i % 2 ? 'roll' : 'put', { pieceKey: 'free', x: i, y: i }),
        ),
      ),
    );
    expect(acks.every((ack) => ack.ok)).toBe(true);
    const expected = Array.from({ length: 180 }, (_, i) => i + 1);
    expect(acks.map((ack) => ack.seq!).sort((a, b) => a - b)).toEqual(expected);

    const events = await app.nest
      .get(PrismaService, { strict: false })
      .matchEvent.findMany({ where: { matchId }, orderBy: { seq: 'asc' } });
    expect(events.map((event) => event.seq)).toEqual(expected);
    await until(() => players.every((player) => player.view.seq === 180));
    for (const player of players) {
      const seqs = player
        .all<{ seq: number }>('match:view')
        .map((view) => view.seq);
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
      expect(player.view.pieces).toHaveLength(97);
    }
  });

  it('se a gravação falha, a jogada não vale e a partida continua', async () => {
    const { players } = await app.match(2);
    const [ana] = players;
    const prisma = app.nest.get(PrismaService, { strict: false });
    const original = prisma.$transaction.bind(prisma);
    const seen = ana.all('match:view').length;
    prisma.$transaction = () => Promise.reject(new Error('banco fora'));
    expect(await ana.act('roll')).toEqual({ ok: false, code: 'InternalError' });
    prisma.$transaction = original;
    expect(ana.all('match:view')).toHaveLength(seen);
    expect(await ana.act('roll')).toEqual({ ok: true, seq: 1 });
  });

  it('expira sala, partida, jogadas e chat juntos', async () => {
    const { players, matchId, room } = await app.match(2);
    await players[0].act('roll');
    await players[0].say('oi');
    const rooms = app.nest.get(RoomsService, { strict: false });
    const days = (count: number) =>
      new Date(Date.now() + count * 24 * 60 * 60 * 1000);
    await rooms.expireIdleRooms(days(6));
    const prisma = app.nest.get(PrismaService, { strict: false });
    expect(await prisma.room.count({ where: { id: room.id } })).toBe(1);

    await rooms.expireIdleRooms(days(8));
    await wait(200);
    const where = { matchId };
    expect(
      await Promise.all([
        prisma.room.count({ where: { id: room.id } }),
        prisma.match.count({ where: { id: matchId } }),
        prisma.matchEvent.count({ where }),
        prisma.chatMessage.count({ where }),
        prisma.chatReadMarker.count({ where }),
      ]),
    ).toEqual([0, 0, 0, 0, 0]);
    expect(await players[0].act('roll')).toMatchObject({
      code: 'MatchNotFound',
    });
  });
});
