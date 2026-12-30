import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLUSTER_BUS } from '../../../../shared/application/cluster-bus.js';
import type { ClusterBus } from '../../../../shared/application/cluster-bus.js';
import { EXCLUSIVE_RUNNER } from '../../../../shared/application/exclusive-runner.js';
import type {
  AfterCommit,
  ExclusiveRunner,
} from '../../../../shared/application/exclusive-runner.js';
import { DomainError } from '../../../../shared/domain/domain-error.js';
import type { Match } from '../../domain/entities/match.js';
import type { Room } from '../../domain/entities/room.js';
import { MatchNotFoundError } from '../../domain/errors/match.errors.js';
import { MATCH_REPOSITORY } from '../../domain/repositories/match.repository.js';
import type { MatchRepository } from '../../domain/repositories/match.repository.js';
import { ROOM_REPOSITORY } from '../../domain/repositories/room.repository.js';
import type { RoomRepository } from '../../domain/repositories/room.repository.js';
import type { MatchPresenceOutput } from '../dtos/match.dto.js';
import { MATCH_NOTIFIER } from '../ports/match-notifier.js';
import type { MatchNotifier } from '../ports/match-notifier.js';
import { MatchPresence } from './match-presence.js';
import { RoomImagesService } from './room-images.service.js';

export interface LiveMatch {
  readonly match: Match;
  readonly room: Room;
}

const MATCH_CHANGED = 'match.changed';
const PRESENCE_CHANGED = 'match.presence';

interface PresenceChanged {
  readonly matchId: string;
  readonly presence: MatchPresenceOutput;
}

/**
 * Partidas abertas nesta instância e a trava de cada sala (RT-001). A cópia em
 * memória só evita reler o estado: antes de usar, ela é conferida com o banco,
 * porque outra instância pode ter gravado uma jogada.
 */
@Injectable()
export class LiveMatches {
  private readonly logger = new Logger(LiveMatches.name);
  private readonly cache = new Map<string, LiveMatch>();
  /** `seq` da última visão enviada daqui. Visão nunca volta no tempo. */
  private readonly sentSeq = new Map<string, number>();
  private readonly sentPresence = new Map<string, string>();

  constructor(
    @Inject(ROOM_REPOSITORY) private readonly rooms: RoomRepository,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(MATCH_NOTIFIER) private readonly notifier: MatchNotifier,
    @Inject(EXCLUSIVE_RUNNER) private readonly runner: ExclusiveRunner,
    @Inject(CLUSTER_BUS) private readonly bus: ClusterBus,
    private readonly presence: MatchPresence,
    private readonly images: RoomImagesService,
  ) {
    bus.subscribe<{ matchId: string }>(MATCH_CHANGED, ({ matchId }) => {
      this.refresh(matchId).catch((error: unknown) =>
        this.logger.error(error instanceof Error ? error.stack : error),
      );
    });
    bus.subscribe<PresenceChanged>(PRESENCE_CHANGED, (change) => {
      const { matchId, presence } = change;
      if (this.presence.localSeats(matchId).size === 0) return;
      this.presence.noteSeats(matchId, presence.connectedSeatNumbers);
      this.showPresence(change);
    });
  }

  /** Tudo que muda sala ou partida passa por aqui, uma tarefa por vez. */
  runInRoom<T>(
    roomId: string,
    task: (afterCommit: AfterCommit) => Promise<T>,
  ): Promise<T> {
    return this.runner.runExclusive(`room:${roomId}`, task);
  }

  async runInMatch<T>(
    matchId: string,
    task: (live: LiveMatch, afterCommit: AfterCommit) => Promise<T>,
  ): Promise<T> {
    const roomId =
      this.cache.get(matchId)?.room.id.value ??
      (await this.matches.findMatchVersion(matchId))?.roomId;
    if (!roomId) throw new MatchNotFoundError();
    try {
      return await this.runInRoom(roomId, async (afterCommit) =>
        task(await this.load(matchId), afterCommit),
      );
    } catch (error) {
      // A gravação não valeu, mas a cópia em memória já pode ter mudado.
      if (!(error instanceof DomainError)) this.cache.delete(matchId);
      throw error;
    }
  }

  /** A versão gravada agora. Dentro da trava, é também a definitiva. */
  async load(matchId: string): Promise<LiveMatch> {
    const version = await this.matches.findMatchVersion(matchId);
    if (!version) {
      this.forget(matchId);
      throw new MatchNotFoundError();
    }
    const cached = this.cache.get(matchId);
    if (
      cached?.match.seq === version.seq &&
      cached.room.hostSeatNumber === version.hostSeatNumber
    ) {
      return cached;
    }
    const match = await this.matches.findMatchById(matchId);
    const room = match && (await this.rooms.findRoomById(match.roomId));
    if (!match || !room) throw new MatchNotFoundError();
    const live = { match, room };
    this.cache.set(matchId, live);
    return live;
  }

  /** Leitura rápida, que pode estar atrasada em relação a outra instância. */
  peek(matchId: string): LiveMatch | null {
    return this.cache.get(matchId) ?? null;
  }

  /** Aplica a mudança, grava e, depois de confirmada, avisa todos. */
  async change(
    live: LiveMatch,
    now: Date,
    mutate: () => void,
    afterCommit: AfterCommit,
  ): Promise<void> {
    const { match, room } = live;
    mutate();
    room.touch(now);
    await this.matches.updateMatch(match.id.value, match, room);
    match.markAsSaved();
    afterCommit(async () => {
      this.sendViews(live);
      await this.bus.publish(MATCH_CHANGED, { matchId: match.id.value });
      if (match.status === 'FINISHED') {
        await this.images.tryDeleteRoomImages(room);
      }
    });
  }

  saveRoom({ room }: LiveMatch): Promise<void> {
    return this.rooms.updateRoom(room.id.value, room);
  }

  /** Envia o que esta instância ainda não enviou. Corrige aviso perdido. */
  async refresh(matchId: string): Promise<void> {
    if (this.presence.localSeats(matchId).size === 0) return;
    this.sendViews(await this.load(matchId));
  }

  /** `onlyIfChanged` serve ao batimento, que confere o tempo todo. */
  async sendPresence(matchId: string, onlyIfChanged = false): Promise<void> {
    const { room } = await this.load(matchId);
    const seats = await this.presence.connectedSeats(matchId, new Date());
    const presence = {
      connectedSeatNumbers: [...seats].sort((a, b) => a - b),
      hostSeatNumber: room.hostSeatNumber,
    };
    const isSame = this.sentPresence.get(matchId) === JSON.stringify(presence);
    if (onlyIfChanged && isSame) return;
    this.showPresence({ matchId, presence });
    await this.bus.publish(PRESENCE_CHANGED, { matchId, presence });
    this.forgetIfEmpty(matchId);
  }

  forget(matchId: string): void {
    this.cache.delete(matchId);
    this.sentSeq.delete(matchId);
    this.sentPresence.delete(matchId);
  }

  forgetIfEmpty(matchId: string): void {
    if (this.presence.localSeats(matchId).size === 0) this.forget(matchId);
  }

  private showPresence({ matchId, presence }: PresenceChanged): void {
    this.sentPresence.set(matchId, JSON.stringify(presence));
    this.notifier.sendPresence(matchId, presence);
  }

  private sendViews({ match, room }: LiveMatch): void {
    const matchId = match.id.value;
    if (match.seq <= (this.sentSeq.get(matchId) ?? -1)) return;
    this.sentSeq.set(matchId, match.seq);
    const now = new Date();
    for (const seat of this.presence.localSeats(matchId)) {
      this.notifier.sendView(match.viewFor(seat, room.game, now));
    }
  }
}
