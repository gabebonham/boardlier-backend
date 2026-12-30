import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { isOnVercel } from './shared/utils/is-on-vercel.js';
import { RealtimeAdapter } from './shared/presentation/ws/realtime.adapter.js';

/** Um jogo com 500 cartas com texto passa do limite padrão de 100 kB. */
const BODY_LIMIT = '1mb';

/** Acima da BR-029, para a regra responder com o próprio erro. */
const IMAGE_LIMIT = '3mb';

/** Sem estas, a API subiria e falharia de um jeito difícil de perceber. */
function assertDeployable(config: ConfigService): void {
  const missing = ['REDIS_URL', 'CRON_SECRET', 'CORS_ORIGINS'].filter(
    (name) => !config.get<string>(name)?.trim(),
  );
  if (missing.length > 0) {
    throw new Error(`Faltam variáveis de ambiente: ${missing.join(', ')}`);
  }
  if ((config.get<string>('JWT_SECRET') ?? '').length < 32) {
    throw new Error('JWT_SECRET precisa ter pelo menos 32 caracteres');
  }
}

/** Configuração usada pelo servidor e pelos testes E2E. */
export function setupApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  if (isOnVercel()) assertDeployable(config);
  const origins = config
    .get<string>('CORS_ORIGINS', '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.useBodyParser('raw', { type: 'image/*', limit: IMAGE_LIMIT });
  // Quantos proxies há na frente. Sem isto, todos teriam o IP do proxy.
  app.set('trust proxy', Number(config.get<string>('TRUST_PROXY', '0')));
  app.enableCors({ origin: origins });
  app.useWebSocketAdapter(new RealtimeAdapter(app, origins));
  app.enableShutdownHooks();

  // Rota pública com a API inteira: só fora da Vercel.
  if (!isOnVercel()) setupDocs(app);
}

function setupDocs(app: NestExpressApplication): void {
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
