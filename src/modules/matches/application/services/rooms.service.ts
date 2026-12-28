import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventBus } from '@nestjs/cqrs';
import type { AuthenticatedUser } from '../../../../shared/application/authenticated-user.js';
import { GuestsService } from '../../../identity/index.js';
import { Match } from '../../domain/entities/match.js';
import { Room } from '../../domain/entities/room.js';
import { RoomNotFoundError } from '../../domain/errors/room.errors.js';
import { MATCH_REPOSITORY } from '../../domain/repositories/match.repository.js';
import type { MatchRepository } from '../../domain/repositories/match.repository.js';
import { ROOM_REPOSITORY } from '../../domain/repositories/room.repository.js';
import type { RoomRepository } from '../../domain/repositories/room.repository.js';
import { RANDOMNESS } from '../../domain/services/randomness.js';
import type { Randomness } from '../../domain/services/randomness.js';
import type { CreateRoomInput, RoomOutput } from '../dtos/room.dto.js';
import { toGameDefinition, toRoomOutput } from '../mappers/room.mapper.js';
import { LiveMatches } from './live-matches.js';
import { MatchPresence } from './match-presence.js';

/** Sem 0, O, 1 e I, que se confundem (NF-001). */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;
const CODE_ATTEMPTS = 5;
const HOST_ABSENCE_MS = 2 * 60 * 1000;
const EXPIRED_BATCH = 50;

@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  constructor(
    private readonly guests: GuestsService,
    private readonly live: LiveMatches,
    private readonly presence: MatchPresence,
    @Inject(ROOM_REPOSITORY) private readonly rooms: RoomRepository,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(RANDOMNESS) private readonly random: Randomness,
    private readonly events: EventBus,
  ) {}

  async createRoom(
    { game, isFirstPlayerRandom }: CreateRoomInput,
    user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    const guest = await this.guests.getGuestById(user.id);
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      const room = Room.create(
        {
          code: this.newCode(),
          game: toGameDefinition(game),
          isFirstPlayerRandom,
          host: { guestId: guest.id, name: guest.name },
        },
        new Date(),
      );
      if (await this.rooms.addRoom(room)) return toRoomOutput(room, user.id);
    }
    throw new Error('Nenhum código de sala livre encontrado');
  }

  async getRoomByCode(
    code: string,
    user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    return toRoomOutput(await this.findRoom(code), user.id);
  }

  async joinRoom(code: string, user: AuthenticatedUser): Promise<RoomOutput> {
    const guest = await this.guests.getGuestById(user.id);
    return this.withRoom(code, async (room) => {
      if (!room.seatOf(user.id)) {
        room.join({ guestId: guest.id, name: guest.name }, new Date());
        await this.rooms.updateRoom(room.id.value, room);
      }
      return toRoomOutput(room, user.id);
    });
  }

  startRoom(code: string, user: AuthenticatedUser): Promise<RoomOutput> {
    return this.withRoom(code, async (room) => {
      room.assertCanStart(user.id);
      const now = new Date();
      const match = Match.create(
        {
          roomId: room.id.value,
          game: room.game,
          seats: room.seats,
          isFirstPlayerRandom: room.isFirstPlayerRandom,
        },
        this.random,
        now,
      );
      room.start(user.id, match.id.value, now);
      await this.matches.addMatch(match, room);
      return toRoomOutput(room, user.id);
    });
  }

  removeSeat(
    code: string,
    seatNumber: number,
    user: AuthenticatedUser,
  ): Promise<void> {
    return this.withRoom(code, async (room) => {
      room.assertCanRemove(user.id, seatNumber);
      const now = new Date();
      if (!room.matchId) {
        room.freeSeat(user.id, seatNumber, now);
        await this.rooms.updateRoom(room.id.value, room);
        return;
      }
      const live = await this.live.load(room.matchId);
      await this.live.change(live, now, () =>
        live.match.removePlayer(seatNumber, room.game, now),
      );
      this.live.forgetIfEmpty(room.matchId);
    });
  }

  /** Job: anfitrião ausente há 2 minutos perde o cargo. */
  async transferAbsentHost(now: Date): Promise<void> {
    for (const matchId of this.presence.activeMatchIds()) {
      const cached = this.live.peek(matchId);
      if (!cached || !this.isHostAbsent(matchId, cached.room, now)) continue;
      await this.live.runInMatch(matchId, async (live) => {
        if (!this.isHostAbsent(matchId, live.room, now)) return;
        const connected = this.presence.connectedSeats(matchId);
        if (!live.room.transferHost(connected)) return;
        await this.live.saveRoom(live);
        this.live.sendPresence(live);
      });
    }
  }

  /** Job: apaga salas sem atividade há 7 dias. */
  async expireIdleRooms(now: Date): Promise<void> {
    for (;;) {
      const expired = await this.rooms.findExpiredRooms(now, EXPIRED_BATCH);
      for (const { id } of expired) await this.expireRoom(id.value, now);
      if (expired.length > 0) {
        this.logger.log(`${expired.length} sala(s) vencida(s) apagada(s)`);
      }
      if (expired.length < EXPIRED_BATCH) return;
    }
  }

  private expireRoom(roomId: string, now: Date): Promise<void> {
    return this.live.runInRoom(roomId, async () => {
      // Pode ter havido atividade enquanto esperava a vez na fila.
      const room = await this.rooms.findRoomById(roomId);
      if (!room?.isExpired(now)) return;
      room.expire(now);
      await this.rooms.deleteRoom(roomId);
      if (room.matchId) this.live.forget(room.matchId);
      await this.events.publishAll(room.pullDomainEvents());
    });
  }

  private isHostAbsent(matchId: string, room: Room, now: Date): boolean {
    return this.presence.isAbsentFor(
      matchId,
      room.hostSeatNumber,
      HOST_ABSENCE_MS,
      now,
    );
  }

  private async withRoom<T>(
    code: string,
    task: (room: Room) => Promise<T>,
  ): Promise<T> {
    const { id } = await this.findRoom(code);
    return this.live.runInRoom(id.value, async () =>
      task(await this.findRoom(code)),
    );
  }

  private async findRoom(code: string): Promise<Room> {
    const room = await this.rooms.findRoomByCode(code.toUpperCase());
    if (!room) throw new RoomNotFoundError();
    return room;
  }

  private newCode(): string {
    return Array.from(
      { length: CODE_LENGTH },
      () => CODE_ALPHABET[this.random.int(CODE_ALPHABET.length)],
    ).join('');
  }
}
