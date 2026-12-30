# Arquitetura do boardlier-backend

Servidor de salas, partidas e chat do Boardlier. NestJS 12, Prisma 7, PostgreSQL 16, Redis, Vercel Blob e Socket.IO, em DDD e monólito modular. Roda na Vercel, com várias instâncias, ou em um servidor só, sem Redis.

O contrato é a fonte da verdade: `docs/contract/project-contract.yaml`.

## Como rodar

```bash
cp .env.example .env          # troque JWT_SECRET
docker compose up -d --build  # API em http://localhost:3000, Swagger em /docs
```

Sem Docker para a API:

```bash
docker compose up -d postgres
npm ci
npm run prisma:deploy
npm run start:dev
```

### Vercel, Neon e Redis

`vercel.json` já define a região (São Paulo), o build e o cron. O build de produção roda `prisma migrate deploy` antes de publicar; o de preview não mexe nas tabelas.

| Variável | Valor |
|---|---|
| `DATABASE_URL` | Neon, com pooler. A integração preenche |
| `DATABASE_URL_UNPOOLED` | Neon, direta. Só as migrations usam. A integração preenche |
| `REDIS_URL` | Endereço TCP com TLS (`rediss://`). API REST não serve |
| `JWT_SECRET` | Pelo menos 32 caracteres |
| `JWT_EXPIRES_IN`, `JWT_ISSUER`, `JWT_AUDIENCE` | `30d`, `boardlier`, `boardlier-app` |
| `BLOB_STORE_ID` | Vercel Blob **privado**. A Vercel preenche ao ligar o Blob ao projeto. Não precisa de `BLOB_READ_WRITE_TOKEN` |
| `CRON_SECRET` | Texto aleatório. A Vercel o envia no cron |
| `CORS_ORIGINS` | Origem do APK. Vale também para o socket |

- Falta de `REDIS_URL`, `CRON_SECRET` ou `CORS_ORIGINS`, ou `JWT_SECRET` curto, impede a API de subir.
- `TRUST_PROXY` não é usado na Vercel: o IP vem de `x-vercel-forwarded-for`.
- O Swagger (`/docs`) só existe fora da Vercel.
- **Preview e produção não podem dividir banco nem Redis.**
- Sem o Blob, a API sobe, mas enviar e baixar imagem responde 500.

| Comando | O que faz |
|---|---|
| `npm run lint` | ESLint, com as fronteiras entre camadas e módulos |
| `npm test` | Domínio e utilitários, sem banco |
| `npm run test:e2e` | REST e socket com Postgres real. Usa Testcontainers ou `TEST_DATABASE_URL` e `TEST_REDIS_URL`. O nome do banco precisa terminar em `_test`: **ele é apagado** |

## 1. Mapa

### REST

| Módulo | Operação | Endpoint | Regras | Status |
|---|---|---|---|---|
| `identity` | `createGuest` | `POST /api/guests` | — | implementado |
| `matches` | `createRoom` | `POST /api/rooms` | BR-001, BR-009, BR-010, BR-011 | implementado |
| `matches` | `getRoomByCode` | `GET /api/rooms/:code` | BR-002 | implementado |
| `matches` | `joinRoom` | `POST /api/rooms/:code/join` | BR-001, BR-002, BR-003, BR-004 | implementado |
| `matches` | `startRoom` | `POST /api/rooms/:code/start` | BR-002, BR-004, BR-005, BR-006, BR-031 | implementado |
| `matches` | `removeSeat` | `DELETE /api/rooms/:code/seats/:number` | BR-002, BR-005, BR-007, BR-008, BR-014, BR-015 | implementado |
| `matches` | `uploadRoomImage` | `PUT /api/rooms/:code/images/:key` | BR-004, BR-005, BR-013, BR-028, BR-029, BR-030 | implementado |
| `matches` | `downloadRoomImage` | `GET /api/rooms/:code/images/:key` | BR-013, BR-028 | implementado |

Também há `GET /api/health`, que confere o banco (NF-006).

### Socket: o cliente envia

| Módulo | Operação | Evento | Regras | Status |
|---|---|---|---|---|
| `matches` | `joinMatch` | `match:join` | BR-012, BR-013 | implementado |
| `matches` | `submitAction` | `match:action` | BR-012, BR-013, BR-014, BR-015, BR-016, BR-017, BR-018, BR-019, BR-020, BR-022, BR-023, BR-024, BR-025 | implementado |
| `matches` | `dragPiece` | `match:drag` | BR-012, BR-013, BR-014, BR-015, BR-016, BR-017, BR-020 | implementado |
| `matches` | `undoAction` | `match:undo` | BR-012, BR-013, BR-014, BR-015, BR-021 | implementado |
| `chat` | `sendChatMessage` | `chat:send` | BR-012, BR-013, BR-014, BR-015, BR-017, BR-025, BR-026, BR-027 | implementado |
| `chat` | `getAllChatMessages` | `chat:history` | BR-012, BR-013, BR-026 | implementado |
| `chat` | `markChatAsRead` | `chat:read` | BR-012, BR-013, BR-026 | implementado |

### Socket: o servidor envia

| Evento | Conteúdo | Para quem | Quando |
|---|---|---|---|
| `match:view` | `MatchView` | Cada assento conectado, com a própria visão. | Ao entrar e depois de cada jogada, desfazer ou remoção. |
| `match:drag` | `PieceDragged` | Os outros assentos. | Durante o arraste de uma peça. |
| `match:presence` | `MatchPresence` | Todos os assentos. | Quando alguém conecta ou cai, e quando o anfitrião muda. |
| `chat:message` | `ChatMessageOutput` | Todos, ou só autor e destinatário se for privada. | Depois de gravar a mensagem. |
| `chat:state` | `ChatState` | Quem acabou de entrar. | Ao entrar na partida, se o chat auxiliar existir. |

### Jobs

| Job | Quando | O que faz |
|---|---|---|
| `heartbeat` | A cada 10 s, em toda instância | Renova a presença e reenvia visão ou presença que não chegou |
| `transferAbsentHost` | Junto com o `heartbeat` | Anfitrião desconectado há 2 minutos: o próximo assento conectado assume |
| `expireIdleRooms` | Cron diário na Vercel, ou a cada hora fora dela | Apaga salas sem atividade há 7 dias, com as imagens |
| `deleteLeftoverImages` | Junto com `expireIdleRooms` | Apaga imagens de partidas encerradas que falharam na hora |

### Regras

| Regra | Módulo | Erro | Onde | Texto |
|---|---|---|---|---|
| BR-001 | identity | `GuestNotFound` | `guests.service.ts` | O convidado do token precisa existir. |
| BR-002 | matches | `RoomNotFound` | `rooms.service.ts` | A sala do código informado precisa existir. |
| BR-003 | matches | `RoomFull` | `room.ts` | A sala não aceita mais pessoas que o máximo de jogadores do jogo. |
| BR-004 | matches | `RoomAlreadyStarted` | `room.ts` | Só dá para entrar numa sala, ou começá-la, enquanto ela está em espera. Quem já tem assento recebe o mesmo assento, mesmo depois do começo. |
| BR-005 | matches | `HostOnly` | `room.ts` | Só o anfitrião começa a partida e remove jogador. |
| BR-006 | matches | `NotEnoughPlayers` | `room.ts` | A partida só começa com pelo menos o mínimo de jogadores do jogo. |
| BR-007 | matches | `SeatNotFound` | `room.ts` | O assento informado precisa existir na sala. |
| BR-008 | matches | `HostCannotBeRemoved` | `room.ts` | O anfitrião não pode remover a si mesmo. |
| BR-009 | matches | `InvalidPlayerRange` | `game-definition.ts` | O mínimo de jogadores não pode ser maior que o máximo. |
| BR-010 | matches | `TooManyCards` | `game-definition.ts` | Um jogo tem no máximo 500 cartas diferentes. |
| BR-011 | matches | `InvalidGameDefinition` | `game-definition.ts` | A cópia do jogo precisa ser coerente: chaves sem repetição, peças iniciais que existem e as opções de cada instrumento ligado preenchidas (tabuleiro, dados, ampulheta, condição de vitória ou de derrota). |
| BR-028 | matches | `ImageNotFound` | `room.ts`, `room-images.service.ts` | A imagem precisa ser do jogo da sala. Para baixar, precisa já ter sido enviada e ainda existir. |
| BR-029 | matches | `InvalidImage` | `room-image.ts` | Só imagem PNG, JPEG ou WebP, conferida pelo conteúdo, de até 2 MB. |
| BR-030 | matches | `ImagesTooLarge` | `room-image.ts` | As imagens de uma sala somam até 20 MB. |
| BR-031 | matches | `ImagesMissing` | `rooms.service.ts` | A partida só começa depois que todas as imagens do jogo chegarem. |
| BR-012 | matches | `MatchNotFound` | `live-matches.ts` | A partida informada precisa existir. |
| BR-013 | matches | `NotInMatch` | `matches.service.ts` | Só quem tem assento na sala acessa a partida e o chat dela. |
| BR-014 | matches | `MatchFinished` | `match.ts` | Partida encerrada não aceita jogada, desfazer nem mensagem. |
| BR-015 | matches | `PlayerOut` | `match-engine.ts` | Quem saiu da partida só assiste e lê, e não pode ser removido de novo. Exceção: o anfitrião que saiu ainda remove jogador e passa a vez de quem está desconectado. |
| BR-016 | matches | `NotYourTurn` | `match-engine.ts` | Em jogo com turnos, só quem está na vez age. Mudar dado de jogador (field), sair (exit) e registrar o resultado do grupo (gfim) valem fora da vez. |
| BR-017 | matches | `InvalidTarget` | `match-engine.ts` | A carta, peça, dado ou jogador da ação precisa existir e estar ao alcance: carta da própria mão ou da mesa, e jogador que ainda não saiu. |
| BR-018 | matches | `EmptyDeck` | `match-engine.ts` | Não dá para comprar nem virar carta com o monte vazio. |
| BR-019 | matches | `PieceOutOfStock` | `match-engine.ts` | Uma peça com quantidade definida não pode passar dela na mesa. |
| BR-020 | matches | `InstrumentOff` | `match-engine.ts` | A ação só vale se o instrumento dela estiver ligado no jogo. |
| BR-021 | matches | `UndoNotAllowed` | `match.ts` | Só dá para desfazer a própria última jogada, se ninguém agiu depois e se o tipo dela permitir (undo em realtime.actions). |
| BR-022 | matches | `FieldAccessDenied` | `match-engine.ts` | Dado privado só é mudado pelo dono. Dado público pode ser mudado por qualquer jogador em jogo. |
| BR-023 | matches | `PassNotAllowed` | `match-engine.ts` | Só o anfitrião, mesmo depois de sair da partida, passa a vez de outro jogador, e só se ele estiver desconectado. |
| BR-024 | matches | `NotCooperative` | `match-engine.ts` | Só jogo cooperativo aceita registrar vitória ou derrota do grupo. |
| BR-025 | matches | `PrivateOff` | `match-engine.ts` | Mensagem para um só jogador exige que o jogo permita mensagens privadas. |
| BR-026 | chat | `ChatOff` | `chat.service.ts` | O chat auxiliar só existe se estiver ligado no jogo e a comunicação não for o instrumento principal. |
| BR-027 | chat | `TooFast` | `chat.service.ts` | Cada jogador envia até 5 mensagens a cada 5 segundos. |

## 2. Context map

| De | Para | Meio | Motivo |
|---|---|---|---|
| `matches` | `identity` | `GuestsService`, pelo `index.ts` | Nome do convidado ao ocupar o assento |
| `chat` | `matches` | `MatchesService`, pelo `index.ts` | Situação da partida e opções de chat |
| `chat` | `matches` | Eventos `PlayerJoinedMatch` e `RoomExpired` | Enviar o estado do chat e apagar as mensagens |

## 3. Como a partida funciona

### Caminho de uma jogada

1. `MatchGateway` recebe `match:action`. `WsHandler` limita a frequência e valida.
2. `LiveMatches` abre uma transação e pega a trava da sala no Postgres. Uma jogada por vez, em todas as instâncias.
3. Confere se a cópia em memória tem o `seq` do banco. Se não, lê de novo.
4. Se o `cid` já foi processado, devolve o mesmo `seq`.
5. `Match.submitAction` chama `match-engine.ts`, que confere as regras e aplica a ação numa cópia do estado.
6. `PrismaMatchRepository.updateMatch` grava jogada e estado.
7. **Depois de confirmada a transação**, esta instância envia as visões dos seus jogadores e avisa as outras.

Se a gravação falha, a cópia em memória é descartada e nada é enviado.

### Várias instâncias

| Peça | Onde | O que faz |
|---|---|---|
| Trava | `prisma-exclusive-runner.ts` | `pg_advisory_xact_lock` por sala e por chat. Dura só a transação, por isso funciona com o pooler do Neon |
| `afterCommit` | `ExclusiveRunner` | Envios e eventos só saem depois de gravar. **Nunca envie nada dentro da tarefa** |
| Avisos | `redis-cluster-bus.ts` | "A partida X mudou", "a mensagem N foi gravada", presença e arraste |
| Presença | `redis-presence-store.ts` | Cada conexão vence em 30 s se não for renovada |
| Limites por IP | `redis-shared-counter.ts` | Criar convidado e errar código de sala |

- **Nada privado passa pelo Redis.** Cada instância recebe só o id, lê o banco e monta as visões dos seus jogadores.
- **Aviso pode se perder.** O `heartbeat` compara com o banco e corrige em até 10 s.
- **Redis fora do ar:** a jogada continua valendo. Quem está em outra instância a recebe no próximo `heartbeat`.
- **Repositório usa `prisma.db()`**, nunca `prisma` direto, para entrar na transação da trava.
- Não aninhe `runExclusive`.

### Privacidade

- `match-view.ts` tem a **única** função que gera o que sai da partida. Ela copia campo a campo.
- Carta virada na mesa é verso para todos, inclusive para quem a jogou.
- O `cardId` muda ao embaralhar, ao entrar virada na mesa e ao sair virada dela.
- A jogada desfeita e o próprio desfazer não aparecem em `recentActions`.
- `match-privacy.spec.ts` joga 360 partidas aleatórias e procura vazamento em cada visão. **Campo novo no estado ou na visão exige atualizar esse teste.**

### Imagens

- A cópia do jogo leva só chaves (`boardImageKey`, `imageKey`). O arquivo sobe à parte, um por pedido, na sala de espera.
- `ImageStorage` tem duas versões: `BlobImageStorage` na Vercel e `FileImageStorage` fora dela.
- **O arquivo sai antes da lista.** Se o Blob falhar, `room_images` continua no banco e o job tenta de novo.
- No fim da partida, a exclusão roda depois das visões. O erro só vai para o log.
- Sala inexistente e sala alheia respondem `NotInMatch`, para a rota não servir de busca de códigos.
- `StreamableFile` é a única resposta HTTP sem o envelope `ApiResponse`.

### Socket para quem faz o app

- Conexão: `io(url, { auth: { token } })`. Token inválido gera `connect_error` com `Unauthorized`.
- Toda confirmação é `{ ok: true, ... }` ou `{ ok: false, code }`. `match:drag` não tem confirmação.
- `code` é o erro da regra, ou `InvalidPayload`, `InternalError` e `TooFast`.
- **`match:view` pode chegar antes da confirmação de `match:join`**, que traz a cópia do jogo. O app deve guardar a visão e desenhar quando tiver os dois.
- O `seq` da visão nunca diminui. Visão com `seq` menor que a atual pode ser ignorada.
- **Transporte:** `transports: ['websocket']`. O servidor não aceita polling.
- **A conexão cai de tempos em tempos na Vercel** (até 5 minutos no plano Hobby). O socket.io volta sozinho, e o app envia `match:join` a cada `connect`. Os outros não veem a queda se ela durar menos de 5 s.
- Ao reconectar, envie `match:join` de novo. Reenvie a jogada sem resposta com o **mesmo** `cid`.
- `x` e `y` são números de 0 a 100.
- Em `FIRST_OUT_LOSES`, vem `loserSeatNumber` e `winnerSeatNumber` fica vazio: os outros venceram.
- A sala de espera consulta `GET /api/rooms/:code` a cada 3 segundos (Q-008).

## 4. Padrões

### Pastas

```
src/
├── main.ts, app.module.ts, app.setup.ts   # app.setup é usado também nos testes
├── shared/
│   ├── application/      # authenticated-user, health-check, cluster-bus, exclusive-runner...
│   ├── domain/           # aggregate-root, entity, domain-error, pagination...
│   ├── infrastructure/   # database/ e redis/
│   ├── presentation/     # auth/, http/ e ws/
│   └── utils/            # generic-mapper, keyed-queue, window-counter
├── modules/<contexto>/
│   ├── domain/           # entities, services, repositories (interfaces), events, errors
│   ├── application/      # services, ports, dtos, mappers, event-handlers
│   ├── infrastructure/   # persistence/ e adaptadores
│   ├── presentation/     # http/ e ws/
│   ├── <contexto>.module.ts
│   └── index.ts          # API pública do módulo
└── generated/            # Prisma Client, fora do git
```

### Dependências (o lint quebra se violadas)

```
presentation   → application → domain
infrastructure → application / domain
domain         → nada, nem biblioteca
módulo         → outro módulo só pelo index.ts
```

### Domínio

- `create()` valida e aplica o estado inicial. `restore()` reconstrói do banco, sem validar.
- Sem setter público: métodos com intenção (`room.start()`).
- Erro de regra é classe de `DomainError`, com `code` igual ao `error` do contrato.
- Sorteio e hora entram como parâmetro (`Randomness`, `now`). O domínio não os cria.
- Evento de domínio é publicado depois de gravar, com `pullDomainEvents()`.

### Nomes

| Ação | Controller | Service | Repository |
|---|---|---|---|
| Buscar todos | `getAllOrders()` | `getAllOrders()` | `findAllOrders()` |
| Buscar por propriedade | `getOrderById()` | `getOrderById()` | `findOrderById()` |
| Criar | `postOrder()` | `createOrder()` | `addOrder()` |
| Alterar | `patchOrder()` | `updateOrder()` | `updateOrder()` |
| Apagar | `deleteOrder()` | `deleteOrder()` | `deleteOrder()` |
| Ação de negócio | `postConfirmOrder()` | `confirmOrder()` | busca + alteração |

- O nome no Service é sempre a `operation` do contrato. Por isso `removeSeat` aparece como `deleteSeat` no controller.
- Nos gateways, o método tem o nome da `operation`.

### Resposta HTTP

- Envelope `ApiResponse`: `{ success, data, error, errorCode, statusCode }`. O controller devolve só o dado.
- `shared/presentation/http/`: `api-response.ts`, `response.interceptor.ts` e `http-exception.filter.ts`.
- `errorCode` só vem em erro de regra. `DELETE` responde 200 com `data: null`.

### Outros

- **Autenticação:** `shared/presentation/auth/`. Guard global, `@Public()`, `@Roles()` e `@CurrentUser()`. No socket, quem confere o token é `ws/realtime.adapter.ts`.
- **Validação e Swagger:** decorators de `http/fields.ts` (`@IntField`, `@StringField`...) juntam os dois.
- **Paginação:** `domain/pagination.ts` e `http/pagination.ts`. Hoje só o histórico do chat pagina, pelo socket.
- **Mapper genérico:** `utils/generic-mapper.ts`, só para dado cru virar DTO. Nunca para criar entidade.
- **ESM:** o NestJS 12 é ESM. Imports relativos terminam em `.js`, e o Jest roda com `--experimental-vm-modules`. Biblioteca CommonJS que importa o NestJS não funciona no Jest com Node 22.
- **Enhancers globais também valem para os gateways** no NestJS 12. Guard, interceptor e filtro conferem `getType()`.

## 5. Como implementar uma task

1. Leia o contrato, este arquivo e o módulo afetado.
2. Se a task muda entidade, regra, endpoint ou evento, peça a atualização do contrato antes.
3. Implemente de dentro para fora: domínio com teste, infra com migration, aplicação, módulo e apresentação.
4. Atualize o mapa acima.
5. Rode lint, build e os dois testes.

Checklist:

- [ ] Regra protegida no domínio, com teste que cita o `BR-xxx`
- [ ] Repositório como interface no domínio e implementado na infra
- [ ] Entrada validada na apresentação
- [ ] Nada privado em visão, evento ou log
- [ ] Mapa atualizado

## 6. Decisões tomadas na implementação

- **`x` e `y` são números**, e não texto como o agent prevê para `decimal`: o app calcula posição o tempo todo.
- **`game`, `state` e `previousState` são JSONB.** `previousState` só existe quando a última jogada pode ser desfeita.
- **Partidas com alguém conectado ficam em memória**, mas só para não reler o estado: o `seq` é conferido no banco a cada jogada.
- **Tamanhos que o contrato não define** (NF-002): chave 64, nome de carta ou peça 100, texto de carta 1.000, valor de dado 200; até 200 modelos de peça, 50 dados do jogador e 500 peças iniciais; pedido REST de 1 MB, de imagem de 3 MB e de socket de 16 kB; até 200 imagens por jogo.
- **Frequência:** REST com 600 pedidos por minuto por IP, 60 para criar convidado e 20 códigos de sala errados a cada 10 minutos. Imagens têm limite próprio, de 3.000 por minuto em cada instância. Socket com 20 eventos por segundo e rajada de 40; o excesso responde `TooFast`. O limite geral do REST conta por instância; os outros, no Redis. O do chat (BR-027) conta no banco.
- **Limites próprios em vez de `@nestjs/throttler`:** a versão 6 é CommonJS e não funciona aqui.
- **Peças iniciais acima da quantidade do modelo** são recusadas como `InvalidGameDefinition`.
- **Dado numérico com texto** é recusado como `InvalidPayload`.
- **Anfitrião:** a busca do próximo dá a volta e pode escolher alguém que já saiu da partida, porque ele ainda pode comandar.

## 7. Pendências

- **Vercel Blob:** os testes usam a pasta local. Só o deploy confirma o Blob e o token OIDC.
- **Primeiro deploy:** só ele confirma o socket, o cron, o IP e as migrations na Vercel.
- **Tamanho do jogo:** 500 cartas com 99 cópias são 49.500 cartas gravadas a cada jogada. O contrato permite; um limite no total evitaria abuso.
- **Peça livre e mensagem de jogada** não têm limite por partida.
- **Convidados** nunca são apagados. O contrato não prevê.
- **Queda no instante da expiração:** se o servidor cair entre apagar a sala e apagar o chat, as mensagens ficam sem dono no banco.
- **Dependências:** `npm audit` aponta falhas em `effect` e `mysql2`, trazidas pelo comando `prisma` 7, usado só no build e nas migrations. O servidor não as usa.
