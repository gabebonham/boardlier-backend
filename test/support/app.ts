import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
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

export async function until(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('A condição não aconteceu');
    await wait(10);
  }
}

export class TestApp {
  private readonly players: Player[] = [];

  private constructor(readonly nest: NestExpressApplication) {}

  static async start(): Promise<TestApp> {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const nest = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });
    setupApp(nest);
    await nest.listen(0);
    return new TestApp(nest);
  }

  get url(): string {
    const { port } = this.nest.getHttpServer().address() as AddressInfo;
    return `http://localhost:${port}`;
  }

  async call<T>(
    method: 'get' | 'post' | 'delete',
    path: string,
    token?: string,
    body?: object,
  ): Promise<ApiResponse<T>> {
    const call = request(this.url)[method](`/api${path}`);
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
    const player = new Player(this, data!.accessToken);
    this.players.push(player);
    return player;
  }

  /** Sala começada, com todos conectados. O primeiro é o anfitrião. */
  async match(
    count: number,
    overrides: Partial<GameDefinition> = {},
  ): Promise<{ players: Player[]; room: RoomOutput; matchId: string }> {
    const players = await Promise.all(
      Array.from({ length: count }, (_, i) => this.guest(`Jogador ${i + 1}`)),
    );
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

  async stop(): Promise<void> {
    this.players.forEach((player) => player.leave());
    // Deixa terminar o que foi publicado sem espera, como o chat:state.
    await wait(100);
    await this.nest.close();
  }
}

export class Player {
  socket?: Socket;
  readonly received: { event: string; payload: unknown }[] = [];

  constructor(
    private app: TestApp,
    readonly token: string,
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
    const socket = io(this.app.url, {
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
