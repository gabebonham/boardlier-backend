import type { INestApplicationContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';
import type { JwtPayload } from '../auth/auth.guard.js';
import {
  RealtimeServer,
  type RealtimeIoServer,
  type RealtimeSocket,
} from './realtime-server.js';

const MAX_MESSAGE_BYTES = 16 * 1024;

/** Socket.IO com o mesmo token do REST, no campo `auth.token` da conexão. */
export class RealtimeAdapter extends IoAdapter {
  constructor(
    private readonly app: INestApplicationContext,
    private readonly allowedOrigins: string[],
  ) {
    super(app);
  }

  override createIOServer(
    port: number,
    options?: ServerOptions,
  ): RealtimeIoServer {
    const server = super.createIOServer(port, {
      ...options,
      // A Vercel só aceita WebSocket, sem o polling que vem por padrão.
      transports: ['websocket'],
      allowUpgrades: false,
      serveClient: false,
      cors: { origin: this.allowedOrigins },
      // O CORS não vale para WebSocket: quem barra a origem é esta função.
      allowRequest: (request, callback) =>
        callback(null, this.isAllowed(request.headers.origin)),
      maxHttpBufferSize: MAX_MESSAGE_BYTES,
    } as ServerOptions) as RealtimeIoServer;
    const jwt = this.app.get(JwtService, { strict: false });

    server.use((socket, next) => {
      this.authenticate(jwt, socket).then(
        () => next(),
        () => next(new Error('Unauthorized')),
      );
    });
    this.app.get(RealtimeServer, { strict: false }).bind(server);
    return server;
  }

  /** App nativo não manda `Origin`. Navegador e WebView mandam. */
  private isAllowed(origin: string | undefined): boolean {
    return origin === undefined || this.allowedOrigins.includes(origin);
  }

  private async authenticate(
    jwt: JwtService,
    socket: RealtimeSocket,
  ): Promise<void> {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string') throw new Error('Unauthorized');
    const { sub, roles } = await jwt.verifyAsync<JwtPayload>(token);
    if (!roles.includes('player')) throw new Error('Unauthorized');
    socket.data = { user: { id: sub, roles } };
  }
}
