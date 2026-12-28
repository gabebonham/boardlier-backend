import { aGame } from '../../../../../test/support/game.js';
import {
  HostCannotBeRemovedError,
  HostOnlyError,
  InvalidGameDefinitionError,
  InvalidPlayerRangeError,
  NotEnoughPlayersError,
  RoomAlreadyStartedError,
  RoomFullError,
  SeatNotFoundError,
  TooManyCardsError,
} from '../errors/room.errors.js';
import type { GameDefinition } from './game-definition.js';
import { Room } from './room.js';

const now = new Date('2026-12-28T12:00:00.000Z');
const guest = (id: string) => ({ guestId: id, name: id });
const aRoom = (overrides: Partial<GameDefinition> = {}) =>
  Room.create(
    {
      code: 'ABC234',
      game: aGame(overrides),
      isFirstPlayerRandom: false,
      host: guest('ana'),
    },
    now,
  );

describe('Room', () => {
  it('coloca quem cria no assento 1, como anfitrião, por 7 dias', () => {
    const room = aRoom();
    expect(room.status).toBe('WAITING');
    expect(room.hostSeatNumber).toBe(1);
    expect(room.expiresAt).toEqual(new Date('2027-01-04T12:00:00.000Z'));
  });

  it('BR-003: não passa do máximo de jogadores', () => {
    const room = aRoom({ maxPlayers: 2 });
    room.join(guest('bia'), now);
    expect(() => room.join(guest('caio'), now)).toThrow(RoomFullError);
  });

  it('BR-004: só entra e começa em espera, e quem já tem assento o mantém', () => {
    const room = aRoom();
    room.join(guest('bia'), now);
    room.start('ana', 'match', now);
    room.join(guest('bia'), now);
    expect(room.seatOf('bia')?.number).toBe(2);
    expect(() => room.join(guest('caio'), now)).toThrow(
      RoomAlreadyStartedError,
    );
    expect(() => room.start('ana', 'outra', now)).toThrow(
      RoomAlreadyStartedError,
    );
  });

  it('BR-005: só o anfitrião começa e remove', () => {
    const room = aRoom();
    room.join(guest('bia'), now);
    expect(() => room.start('bia', 'match', now)).toThrow(HostOnlyError);
    expect(() => room.freeSeat('bia', 1, now)).toThrow(HostOnlyError);
    expect(() => room.freeSeat('estranho', 1, now)).toThrow(HostOnlyError);
  });

  it('BR-006: exige o mínimo de jogadores', () => {
    expect(() => aRoom().start('ana', 'match', now)).toThrow(
      NotEnoughPlayersError,
    );
  });

  it('BR-007 e BR-008: remove só assento que existe e não é o do anfitrião', () => {
    const room = aRoom();
    expect(() => room.freeSeat('ana', 9, now)).toThrow(SeatNotFoundError);
    expect(() => room.freeSeat('ana', 1, now)).toThrow(
      HostCannotBeRemovedError,
    );
  });

  it('quem entra ocupa o menor número livre', () => {
    const room = aRoom();
    room.join(guest('bia'), now);
    room.join(guest('caio'), now);
    room.freeSeat('ana', 2, now);
    room.join(guest('duda'), now);
    expect(room.seats.map((seat) => seat.name)).toEqual([
      'ana',
      'duda',
      'caio',
    ]);
  });

  it('BR-009 e BR-010: limites do jogo', () => {
    expect(() => aRoom({ minPlayers: 5 })).toThrow(InvalidPlayerRangeError);
    const [card] = aGame().cards;
    const cards = Array.from({ length: 501 }, (_, i) => ({
      ...card,
      key: `${i}`,
    }));
    expect(() => aRoom({ cards })).toThrow(TooManyCardsError);
    expect(() => aRoom({ cards: cards.slice(1) })).not.toThrow();
  });

  const [pawn] = aGame().pieces;
  const [life] = aGame().playerFields;
  const start = { pieceKey: 'pawn', x: 0, y: 0, rotation: 0 };
  it.each<[string, Partial<GameDefinition>]>([
    ['tabuleiro sem tamanho', { boardRows: null }],
    [
      'cartas no centro, mas desligadas',
      { mainInstrument: 'CARDS', hasCards: false },
    ],
    ['dados sem lados', { diceSides: null }],
    ['ampulheta sem tempo', { timerSeconds: null }],
    ['sem condição de vitória', { winCondition: null }],
    ['cooperativo sem condição de derrota', { mode: 'COOPERATIVE' }],
    ['peça repetida', { pieces: [pawn, pawn] }],
    ['dado repetido', { playerFields: [life, life] }],
    [
      'peça inicial sem modelo',
      { startingPieces: [{ ...start, pieceKey: 'x' }] },
    ],
    ['peças iniciais demais', { startingPieces: [start, start, start] }],
  ])('BR-011: recusa %s', (_name, overrides) => {
    expect(() => aRoom(overrides)).toThrow(InvalidGameDefinitionError);
  });

  it('transfere o cargo ao próximo assento conectado, dando a volta', () => {
    const room = aRoom();
    ['bia', 'caio', 'duda'].forEach((name) => room.join(guest(name), now));
    expect(room.transferHost(new Set([3, 4]))).toBe(true);
    expect(room.hostSeatNumber).toBe(3);
    expect(room.transferHost(new Set([2]))).toBe(true);
    expect(room.hostSeatNumber).toBe(2);
    expect(room.transferHost(new Set([2]))).toBe(false);
  });
});
