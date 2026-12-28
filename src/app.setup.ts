import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { RealtimeAdapter } from './shared/presentation/ws/realtime.adapter.js';

/** Um jogo com 500 cartas com texto passa do limite padrão de 100 kB. */
const BODY_LIMIT = '1mb';

/** Configuração usada pelo servidor e pelos testes E2E. */
export function setupApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  const origins = config
    .get<string>('CORS_ORIGINS', '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: BODY_LIMIT });
  // Quantos proxies há na frente. Sem isto, todos teriam o IP do proxy.
  app.set('trust proxy', Number(config.get<string>('TRUST_PROXY', '0')));
  app.enableCors({ origin: origins });
  app.useWebSocketAdapter(new RealtimeAdapter(app, origins));
  app.enableShutdownHooks();

  const document = new DocumentBuilder()
    .setTitle('boardlier')
    .setDescription(
      'Salas e convidados. Partida e chat usam Socket.IO: ver ARCHITECTURE.md.',
    )
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, document),
  );
}
