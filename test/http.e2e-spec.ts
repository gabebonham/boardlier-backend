import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { GuestsService } from '../src/modules/identity/index.js';
import type { RoomOutput } from '../src/modules/matches/application/dtos/room.dto.js';
import { aGame } from './support/game.js';
import { TestApp } from './support/app.js';

describe('REST', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await TestApp.start();
  });
  afterAll(() => app.stop());

  it('cria convidado, com o nome sem espaços nas pontas', async () => {
    const response = await app.call('post', '/guests', undefined, {
      name: '  Ana ',
    });
    expect(response).toEqual({
      success: true,
      data: {
        id: expect.any(String) as string,
        name: 'Ana',
        accessToken: expect.any(String) as string,
      },
      error: null,
      errorCode: null,
      statusCode: 201,
    });
    for (const name of ['   ', 'x'.repeat(21), undefined]) {
      const invalid = await app.call('post', '/guests', undefined, { name });
      expect(invalid.statusCode).toBe(400);
    }
  });

  it('responde saúde e documentação sem token', async () => {
    expect((await app.call('get', '/health')).data).toEqual({ status: 'ok' });
    const docs = await request(app.url).get('/docs-json');
    expect(Object.keys((docs.body as { paths: object }).paths).sort()).toEqual([
      '/api/guests',
      '/api/health',
      '/api/rooms',
      '/api/rooms/{code}',
      '/api/rooms/{code}/images/{key}',
      '/api/rooms/{code}/join',
      '/api/rooms/{code}/seats/{number}',
      '/api/rooms/{code}/start',
    ]);
  });

  it('401 sem token, com outra audiência ou vencido; 403 sem o papel', async () => {
    const jwt = app.nest.get(JwtService, { strict: false });
    const payload = { sub: 'x', roles: ['player'] };
    const tokens = [
      undefined,
      'lixo',
      await jwt.signAsync(payload, { audience: 'outra' }),
      await jwt.signAsync(payload, { expiresIn: -10 }),
    ];
    for (const token of tokens) {
      const { statusCode } = await app.call('get', '/rooms/ABC234', token);
      expect(statusCode).toBe(401);
    }
    const noRole = await jwt.signAsync({ sub: 'x', roles: [] });
    const { statusCode } = await app.call('get', '/rooms/ABC234', noRole);
    expect(statusCode).toBe(403);
  });

  it('erro inesperado não vaza detalhe interno', async () => {
    const ana = await app.guest('Ana');
    const guests = app.nest.get(GuestsService, { strict: false });
    const original = guests.getGuestById.bind(guests);
    guests.getGuestById = () => Promise.reject(new Error('senha do banco'));
    const response = await app.call('post', '/rooms', ana.token, {
      game: aGame(),
      isFirstPlayerRandom: false,
    });
    guests.getGuestById = original;
    expect(response).toMatchObject({
      statusCode: 500,
      error: 'Erro interno do servidor',
      errorCode: null,
    });
  });

  it('BR-001: token de convidado que não existe', async () => {
    const jwt = app.nest.get(JwtService, { strict: false });
    const ghost = await jwt.signAsync({
      sub: '00000000-0000-4000-8000-000000000000',
      roles: ['player'],
    });
    const response = await app.call('post', '/rooms', ghost, {
      game: aGame(),
      isFirstPlayerRandom: false,
    });
    expect(response).toMatchObject({
      statusCode: 404,
      errorCode: 'GuestNotFound',
    });
  });

  it('valida a cópia do jogo e o tamanho do pedido', async () => {
    const ana = await app.guest('Ana');
    const send = (game: object) =>
      app.call('post', '/rooms', ana.token, {
        game,
        isFirstPlayerRandom: false,
      });
    const [card] = aGame().cards;
    const cards = (count: number, text: string | null = null) =>
      Array.from({ length: count }, (_, i) => ({ ...card, key: `${i}`, text }));

    expect((await send({ ...aGame(), extra: 1 })).statusCode).toBe(400);
    expect((await send({ ...aGame(), maxPlayers: 13 })).statusCode).toBe(400);
    expect(
      await send({ ...aGame(), minPlayers: 4, maxPlayers: 2 }),
    ).toMatchObject({ statusCode: 400, errorCode: 'InvalidPlayerRange' });
    expect(await send({ ...aGame(), cards: cards(501) })).toMatchObject({
      statusCode: 400,
      errorCode: 'TooManyCards',
    });
    expect(
      (await send({ ...aGame(), cards: cards(500, 'a'.repeat(1000)) }))
        .statusCode,
    ).toBe(201);
    expect(
      (await send({ ...aGame(), cards: cards(1000, 'a'.repeat(2000)) }))
        .statusCode,
    ).toBe(413);
  });

  it('sala: entrar, repetir, encher, remover e começar', async () => {
    const [ana, bia, caio] = await Promise.all(
      ['Ana', 'Bia', 'Caio'].map((name) => app.guest(name)),
    );
    const code = await ana.createRoom({ maxPlayers: 2 });
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    const room = (
      method: 'get' | 'post' | 'delete',
      path: string,
      token: string,
    ) => app.call<RoomOutput>(method, `/rooms/${path}`, token);

    expect(await room('post', `${code}/start`, ana.token)).toMatchObject({
      statusCode: 422,
      errorCode: 'NotEnoughPlayers',
    });
    // Os dois ao mesmo tempo, para uma vaga só.
    const joins = await Promise.all(
      [bia, caio].map(({ token }) =>
        room('post', `${code.toLowerCase()}/join`, token),
      ),
    );
    expect(joins.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const inside = joins[0].success ? bia : caio;
    const outside = joins[0].success ? caio : bia;

    expect((await room('get', code, outside.token)).data).toMatchObject({
      mySeatNumber: null,
      status: 'WAITING',
      seats: [{ number: 1 }, { number: 2 }],
    });
    expect(await room('delete', `${code}/seats/1`, inside.token)).toMatchObject(
      { statusCode: 403, errorCode: 'HostOnly' },
    );
    expect(await room('delete', `${code}/seats/2`, ana.token)).toEqual({
      success: true,
      data: null,
      error: null,
      errorCode: null,
      statusCode: 200,
    });
    await room('post', `${code}/join`, outside.token);

    const starts = await Promise.all([
      room('post', `${code}/start`, ana.token),
      room('post', `${code}/start`, ana.token),
    ]);
    expect(starts.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await room('post', `${code}/join`, inside.token)).toMatchObject({
      errorCode: 'RoomAlreadyStarted',
    });
    expect(
      (await room('post', `${code}/join`, outside.token)).data,
    ).toMatchObject({ mySeatNumber: 2, matchId: expect.any(String) as string });
  });

  it('manutenção só aceita o segredo do cron', async () => {
    const run = (token?: string) =>
      app.call('get', '/internal/maintenance', token);
    const ana = await app.guest('Ana');
    expect((await run()).statusCode).toBe(401);
    expect((await run(ana.token)).statusCode).toBe(401);
    expect((await run('cron-so-para-testes')).statusCode).toBe(200);
  });

  it('NF-001: bloqueia o IP depois de 20 códigos errados', async () => {
    const ana = await app.guest('Ana');
    const statuses: number[] = [];
    for (let i = 0; i < 21; i += 1) {
      const { statusCode } = await app.call('get', '/rooms/ZZZZZZ', ana.token);
      statuses.push(statusCode);
    }
    expect(statuses.slice(0, 20).every((status) => status === 404)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});
