import type { GameDefinition } from '../../src/modules/matches/domain/entities/game-definition.js';
import type {
  ActionType,
  MatchActionData,
} from '../../src/modules/matches/domain/entities/match-state.js';
import { Match } from '../../src/modules/matches/domain/entities/match.js';
import type { Randomness } from '../../src/modules/matches/domain/services/randomness.js';
import { aGame } from './game.js';

/** Sorteio repetível, para a falha de um teste aleatório ser reproduzida. */
export class SeededRandom implements Randomness {
  private ids = 0;

  constructor(private state: number) {}

  int(max: number): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return Math.floor((this.state / 2 ** 32) * max);
  }

  id(): string {
    this.ids += 1;
    return `id-${this.ids}`;
  }
}

/** Partida com atalhos para agir em nome de um assento. */
export class MatchDriver {
  readonly match: Match;
  readonly random: SeededRandom;
  connected = new Set<number>();
  hostSeatNumber = 1;
  now = new Date('2026-12-28T12:00:00.000Z');
  private cids = 0;

  constructor(
    readonly game: GameDefinition = aGame(),
    readonly players = 3,
    seed = 1,
  ) {
    this.random = new SeededRandom(seed);
    this.connected = new Set(this.seats);
    this.match = Match.create(
      {
        roomId: 'room',
        game,
        isFirstPlayerRandom: false,
        seats: this.seats.map((number) => ({
          number,
          guestId: `guest-${number}`,
          name: `Jogador ${number}`,
        })),
      },
      this.random,
      this.now,
    );
  }

  get seats(): number[] {
    return Array.from({ length: this.players }, (_, i) => i + 1);
  }

  act(seatNumber: number, type: ActionType, data: MatchActionData = {}): void {
    this.match.submitAction(type, data, this.cid(), {
      game: this.game,
      seatNumber,
      hostSeatNumber: this.hostSeatNumber,
      connectedSeats: this.connected,
      now: this.now,
      random: this.random,
    });
  }

  undo(seatNumber: number): void {
    this.match.undo(seatNumber, this.cid(), this.now);
  }

  remove(seatNumber: number): void {
    this.match.removePlayer(seatNumber, this.game, this.now);
  }

  view(seatNumber: number) {
    return this.match.viewFor(seatNumber, this.game, this.now);
  }

  hand(seatNumber: number) {
    return this.match.state.players[seatNumber - 1].hand;
  }

  private cid(): string {
    this.cids += 1;
    return `cid-${this.cids}`;
  }
}
