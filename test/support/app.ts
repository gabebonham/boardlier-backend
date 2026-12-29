import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { setupApp } from '../../src/app.setup.js';
import type { GameDefinition } from '../../src/modules/matches/domain/entities/game-definition.js';
import type {
  ActionType,
  MatchActionData,
} from '../../src/modules/matches/domain/entities/match-state.js';
import type { MatchView } from '../../src/modules/matches/domain/services/match-view.js';
import type { ApiResponse } from '../../src/shared/presentation/http/api-response.js';
import { MatchesService } from '../../src/modules/matches/application/services/matches.service.js';
import { RoomsService } from '../../src/modules/matches/application/services/rooms.service.js';
import type { RoomOutput } from '../../src/modules/matches/application/dtos/room.dto.js';
import { aGame } from './game.js';

export interface Ack {
  readonly ok: boolean;
  readonly code?: string;
  readonly seq?: number;
  readonly number?: number;
  readonly seatNumber?: number;
  readonly game?: GameDefinition;
  readonly items?: { readonly number: number; readonly text: string }[];
  readonly total?: number;
}

export const wait = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function until(
  condition: () => boolean,
  withinMs = 5_000,
): Promise<void> {
  const deadline = Date.now() + withinMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('A condição não aconteceu');
    await wait(10);
  }
}

/** Os limites por IP ficam no Redis e valeriam de um teste para o outro. */
async function clearRateLimits(): Promise<void> {
  const redis = new Redis(process.env.TEST_REDIS_URL!);
  const keys = await redis.keys('boardlier:rate:*');
  if (keys.length > 0) await redis.del(keys);
  redis.disconnect();
}

export class TestApp {
  private readonly players: Player[] = [];
  private calls = 0;
  private next = 0;

  private constructor(
    /** Mais de uma: os jogadores se dividem entre elas. */
    readonly instances: NestExpressApplication[],
  ) {}

  /** Com mais de uma instância, elas só se falam pelo Redis e pelo banco. */
  static async start(count = 1): Promise<TestApp> {
    if (count > 1) process.env.REDIS_URL = process.env.TEST_REDIS_URL;
    else delete process.env.REDIS_URL;
    await clearRateLimits();
    const instances: NestExpressApplication[] = [];
    for (let i = 0; i < count; i += 1) instances.push(await this.startOne());
    return new TestApp(instances);
  }

  private static async startOne(): Promise<NestExpressApplication> {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const nest = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });
    setupApp(nest);
    await nest.listen(0);
    return nest;
  }

  get nest(): NestExpressApplication {
    return this.instances[0];
  }

  get url(): string {
    return this.urlOf(0);
  }

  urlOf(index: number): string {
    const nest = this.instances[index % this.instances.length];
    const { port } = nest.getHttpServer().address() as AddressInfo;
    return `http://localhost:${port}`;
  }

  async call<T>(
    method: 'get' | 'post' | 'delete',
    path: string,
    token?: string,
    body?: object,
  ): Promise<ApiResponse<T>> {
    this.calls += 1;
    const call = request(this.urlOf(this.calls))[method](`/api${path}`);
    if (token) call.set('Authorization', `Bearer ${token}`);
    const response = await call.send(body);
    expect(response.status).toBe((response.body as ApiResponse<T>).statusCode);
    return response.body as ApiResponse<T>;
  }

  async guest(name: string): Promise<Player> {
    const { data } = await this.call<{ accessToken: string }>(
      'post',
      '/guests',
      undefined,
      { name },
    );
    const player = new Player(this, data!.accessToken, this.next);
    this.players.push(player);
    this.next += 1;
    return player;
  }

  /** Sala começada, com todos conectados. O primeiro é o anfitrião. */
  async match(
    count: number,
    overrides: Partial<GameDefinition> = {},
  ): Promise<{ players: Player[]; room: RoomOutput; matchId: string }> {
    // Um por vez: a ordem define em qual instância cada um conecta.
    this.next = 0;
    const players: Player[] = [];
    for (let i = 1; i <= count; i += 1) {
      players.push(await this.guest(`Jogador ${i}`));
    }
    const [host, ...others] = players;
    const code = await host.createRoom(overrides);
    for (const player of others) {
      await this.call('post', `/rooms/${code}/join`, player.token);
    }
    const { data } = await this.call<RoomOutput>(
      'post',
      `/rooms/${code}/start`,
      host.token,
    );
    const matchId = data!.matchId!;
    for (const player of players) await player.join(matchId);
    return { players, room: data!, matchId };
  }

  /** Faz o tempo passar para o batimento, em passos menores que o vencimento. */
  async advance(seconds: number): Promise<void> {
    const start = Date.now();
    for (let passed = 10; passed <= seconds; passed += 10) {
      const now = new Date(start + passed * 1000);
      for (const nest of this.instances) {
        await nest.get(MatchesService, { strict: false }).syncLocalMatches(now);
      }
      for (const nest of this.instances) {
        await nest.get(RoomsService, { strict: false }).transferAbsentHost(now);
      }
    }
  }

  async stop(): Promise<void> {
    this.players.forEach((player) => player.leave());
    // Deixa terminar o que foi publicado sem espera, como o chat:state.
    await wait(100);
    await Promise.all(this.instances.map((nest) => nest.close()));
  }
}

export class Player {
  socket?: Socket;
  readonly received: { event: string; payload: unknown }[] = [];

  constructor(
    private app: TestApp,
    readonly token: string,
    private readonly index: number,
  ) {}

  /** Continua em outro servidor, com o mesmo token. */
  moveTo(app: TestApp): void {
    this.leave();
    this.app = app;
    this.received.length = 0;
  }

  async createRoom(overrides: Partial<GameDefinition> = {}): Promise<string> {
    const { data, error } = await this.app.call<RoomOutput>(
      'post',
      '/rooms',
      this.token,
      { game: aGame(overrides), isFirstPlayerRandom: false },
    );
    if (!data) throw new Error(error ?? 'sem sala');
    return data.code;
  }

  async connect(): Promise<Socket> {
    const socket = io(this.app.urlOf(this.index), {
      auth: { token: this.token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    this.socket = socket;
    socket.onAny((event: string, payload: unknown) => {
      this.received.push({ event, payload });
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    return socket;
  }

  async join(matchId: string): Promise<Ack> {
    if (!this.socket?.connected) await this.connect();
    return this.send('match:join', { matchId });
  }

  send(event: string, payload: unknown): Promise<Ack> {
    return this.socket!.timeout(5_000).emitWithAck(
      event,
      payload,
    ) as Promise<Ack>;
  }

  act(
    type: ActionType,
    data: MatchActionData = {},
    cid: string = randomUUID(),
  ): Promise<Ack> {
    return this.send('match:action', { cid, type, data });
  }

  say(text: string, targetSeatNumber?: number, cid = randomUUID()) {
    return this.send('chat:send', { cid, text, targetSeatNumber });
  }

  all<T>(event: string): T[] {
    return this.received
      .filter((item) => item.event === event)
      .map((item) => item.payload as T);
  }

  get view(): MatchView {
    return this.all<MatchView>('match:view').at(-1)!;
  }

  leave(): void {
    this.socket?.disconnect();
  }
}
