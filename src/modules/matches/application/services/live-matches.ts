import { Inject, Injectable } from '@nestjs/common';
import { KeyedQueue } from '../../../../shared/utils/keyed-queue.js';
import type { Match } from '../../domain/entities/match.js';
import type { Room } from '../../domain/entities/room.js';
import { MatchNotFoundError } from '../../domain/errors/match.errors.js';
import { MATCH_REPOSITORY } from '../../domain/repositories/match.repository.js';
import type { MatchRepository } from '../../domain/repositories/match.repository.js';
import { ROOM_REPOSITORY } from '../../domain/repositories/room.repository.js';
import type { RoomRepository } from '../../domain/repositories/room.repository.js';
import { MATCH_NOTIFIER } from '../ports/match-notifier.js';
import type { MatchNotifier } from '../ports/match-notifier.js';
import { MatchPresence } from './match-presence.js';

export interface LiveMatch {
  readonly match: Match;
  readonly room: Room;
}

/**
 * Partidas abertas em memória e a fila de cada sala (RT-001). O banco é sempre
 * gravado antes do envio; se a gravação falha, a cópia em memória é descartada.
 */
@Injectable()
export class LiveMatches {
  private readonly queue = new KeyedQueue();
  private readonly cache = new Map<string, LiveMatch>();

  constructor(
    @Inject(ROOM_REPOSITORY) private readonly rooms: RoomRepository,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(MATCH_NOTIFIER) private readonly notifier: MatchNotifier,
    private readonly presence: MatchPresence,
  ) {}

  /** Tudo que muda sala ou partida passa por aqui, uma tarefa por vez. */
  runInRoom<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    return this.queue.run(roomId, task);
  }

  async runInMatch<T>(
    matchId: string,
    task: (live: LiveMatch) => Promise<T>,
  ): Promise<T> {
    const roomId =
      this.cache.get(matchId)?.room.id.value ??
      (await this.matches.findMatchById(matchId))?.roomId;
    if (!roomId) throw new MatchNotFoundError();
    return this.runInRoom(roomId, async () => task(await this.load(matchId)));
  }

  /** Só dentro da fila da sala. */
  async load(matchId: string): Promise<LiveMatch> {
    const cached = this.cache.get(matchId);
    if (cached) return cached;
    const match = await this.matches.findMatchById(matchId);
    const room = match && (await this.rooms.findRoomById(match.roomId));
    if (!match || !room) throw new MatchNotFoundError();
    const live = { match, room };
    this.cache.set(matchId, live);
    return live;
  }

  /** Leitura rápida, fora da fila. */
  peek(matchId: string): LiveMatch | null {
    return this.cache.get(matchId) ?? null;
  }

  /** Aplica a mudança, grava tudo e envia a cada assento a própria visão. */
  async change(
    { match, room }: LiveMatch,
    now: Date,
    mutate: () => void,
  ): Promise<void> {
    mutate();
    try {
      room.touch(now);
      await this.matches.updateMatch(match.id.value, match, room);
      match.markAsSaved();
    } catch (error) {
      this.cache.delete(match.id.value);
      throw error;
    }
    for (const seat of this.presence.connectedSeats(match.id.value)) {
      this.notifier.sendView(match.viewFor(seat, room.game, now));
    }
  }

  async saveRoom({ match, room }: LiveMatch): Promise<void> {
    try {
      await this.rooms.updateRoom(room.id.value, room);
    } catch (error) {
      this.cache.delete(match.id.value);
      throw error;
    }
  }

  sendPresence({ match, room }: LiveMatch): void {
    this.notifier.sendPresence(match.id.value, {
      connectedSeatNumbers: [
        ...this.presence.connectedSeats(match.id.value),
      ].sort((a, b) => a - b),
      hostSeatNumber: room.hostSeatNumber,
    });
  }

  forget(matchId: string): void {
    this.cache.delete(matchId);
  }

  forgetIfEmpty(matchId: string): void {
    if (this.presence.connectedSeats(matchId).size === 0) this.forget(matchId);
  }
}
