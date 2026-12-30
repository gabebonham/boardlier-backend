import { existsSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import type { RoomOutput } from '../src/modules/matches/application/dtos/room.dto.js';
import { IMAGE_STORAGE } from '../src/modules/matches/application/ports/image-storage.js';
import type { ImageStorage } from '../src/modules/matches/application/ports/image-storage.js';
import { RoomImagesService } from '../src/modules/matches/application/services/room-images.service.js';
import { RoomsService } from '../src/modules/matches/application/services/rooms.service.js';
import { PrismaService } from '../src/shared/infrastructure/database/prisma.service.js';
import { TestApp, type Player } from './support/app.js';
import { aGame, aPng } from './support/game.js';

const [card, ...cards] = aGame().cards;
const withImages = {
  boardImageKey: 'board',
  boardImageRatio: 0.7,
  boardColumns: null,
  boardRows: null,
  cards: [{ ...card, imageKey: 'card' }, ...cards],
};

describe('Imagens da sala', () => {
  let app: TestApp;
  let ana: Player;
  let bia: Player;
  let code: string;

  beforeAll(async () => {
    app = await TestApp.start();
    [ana, bia] = [await app.guest('Ana'), await app.guest('Bia')];
  });
  afterAll(() => app.stop());
  beforeEach(async () => {
    code = await ana.createRoom(withImages);
    await app.call('post', `/rooms/${code}/join`, bia.token);
  });

  const send = (
    token: string,
    key: string,
    content: Buffer = aPng(),
    type = 'image/png',
  ) =>
    request(app.url)
      .put(`/api/rooms/${code}/images/${key}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', type)
      .send(content);
  const download = (token: string, key: string) =>
    request(app.url)
      .get(`/api/rooms/${code}/images/${key}`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
  const room = async () =>
    (await app.call<RoomOutput>('get', `/rooms/${code}`, bia.token)).data!;
  const start = () =>
    app.call<RoomOutput>('post', `/rooms/${code}/start`, ana.token);
  const fileOf = (roomId: string, key: string) =>
    join(process.env.IMAGES_DIR!, 'rooms', roomId, key);

  it('envia, baixa igual, começa e apaga no fim da partida', async () => {
    expect(await room()).toMatchObject({
      imageKeys: ['board', 'card'],
      missingImageKeys: ['board', 'card'],
    });
    const content = aPng(300_000);
    expect((await send(ana.token, 'board', content)).body).toEqual({
      success: true,
      data: null,
      error: null,
      errorCode: null,
      statusCode: 200,
    });
    expect(await start()).toMatchObject({
      statusCode: 422,
      errorCode: 'ImagesMissing',
    });
    await send(ana.token, 'card');
    expect((await room()).missingImageKeys).toEqual([]);

    const response = await download(bia.token, 'board');
    expect(response.headers).toMatchObject({
      'content-type': 'image/png',
      'x-content-type-options': 'nosniff',
    });
    expect(content.equals(response.body as Buffer)).toBe(true);

    const { data } = await start();
    const ack = await bia.join(data!.matchId!);
    expect(ack.game).toMatchObject({ boardImageKey: 'board' });
    expect(existsSync(fileOf(data!.id, 'board'))).toBe(true);
    expect((await download(bia.token, 'card')).status).toBe(200);

    expect((await bia.act('exit')).ok).toBe(true);
    expect(existsSync(fileOf(data!.id, 'board'))).toBe(false);
    expect((await download(bia.token, 'board')).status).toBe(404);
  });

  it('BR-004, BR-005, BR-013, BR-028 e BR-029 pela rota', async () => {
    const caio = await app.guest('Caio');
    const errorOf = async (call: ReturnType<typeof send>) => {
      const response = await call;
      const body = response.body as { errorCode: string | null };
      return [response.status, body.errorCode];
    };
    expect(await errorOf(send(bia.token, 'board'))).toEqual([403, 'HostOnly']);
    expect(await errorOf(send(ana.token, 'x'))).toEqual([404, 'ImageNotFound']);
    expect(await errorOf(send(caio.token, 'board'))).toEqual([
      403,
      'NotInMatch',
    ]);
    const invalid = [400, 'InvalidImage'];
    const svg = Buffer.from('<svg/>');
    expect(await errorOf(send(ana.token, 'board', svg))).toEqual(invalid);
    expect(
      await errorOf(send(ana.token, 'board', aPng(), 'text/html')),
    ).toEqual(invalid);
    const big = aPng(2 * 1024 * 1024 + 1);
    expect(await errorOf(send(ana.token, 'board', big))).toEqual(invalid);
    const huge = aPng(4 * 1024 * 1024);
    expect((await send(ana.token, 'board', huge)).status).toBe(413);

    await send(ana.token, 'board');
    expect((await download(caio.token, 'board')).status).toBe(403);
    expect((await download(bia.token, 'card')).status).toBe(404);
    // Código errado e sala alheia dão a mesma resposta.
    code = 'ZZZZZZ';
    expect((await download(caio.token, 'board')).status).toBe(403);
  });

  it('recusa chave que não serve de nome de arquivo', async () => {
    const { statusCode } = await app.call('post', '/rooms', ana.token, {
      game: aGame({ ...withImages, boardImageKey: '../../x' }),
      isFirstPlayerRandom: false,
    });
    expect(statusCode).toBe(400);
  });

  it('job apaga o que falhou no fim da partida', async () => {
    await send(ana.token, 'board');
    await send(ana.token, 'card');
    const { data } = await start();
    await bia.join(data!.matchId!);
    const storage = app.nest.get<ImageStorage>(IMAGE_STORAGE, {
      strict: false,
    });
    const original = storage.remove.bind(storage);
    storage.remove = () => Promise.reject(new Error('fora do ar'));
    expect((await bia.act('exit')).ok).toBe(true);
    storage.remove = original;
    expect(existsSync(fileOf(data!.id, 'board'))).toBe(true);

    const images = app.nest.get(RoomImagesService, { strict: false });
    await images.deleteLeftoverImages();
    expect(existsSync(fileOf(data!.id, 'board'))).toBe(false);
    const prisma = app.nest.get(PrismaService, { strict: false });
    expect(await prisma.roomImage.count({ where: { roomId: data!.id } })).toBe(
      0,
    );
  });

  it('sala vencida: apaga as imagens; se falhar, a sala espera', async () => {
    await send(ana.token, 'board');
    const { id } = await room();
    const rooms = app.nest.get(RoomsService, { strict: false });
    const prisma = app.nest.get(PrismaService, { strict: false });
    const storage = app.nest.get<ImageStorage>(IMAGE_STORAGE, {
      strict: false,
    });
    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const original = storage.remove.bind(storage);
    storage.remove = () => Promise.reject(new Error('fora do ar'));
    await rooms.expireIdleRooms(later);
    storage.remove = original;
    expect(await prisma.room.count({ where: { id } })).toBe(1);

    await rooms.expireIdleRooms(later);
    expect(await prisma.room.count({ where: { id } })).toBe(0);
    expect(existsSync(fileOf(id, 'board'))).toBe(false);
  });
});
