import { aGame, aPng } from '../../../../../test/support/game.js';
import {
  HostOnlyError,
  ImageNotFoundError,
  ImagesTooLargeError,
  InvalidGameDefinitionError,
  InvalidImageError,
  RoomAlreadyStartedError,
} from '../errors/room.errors.js';
import { gameImageKeys, type GameDefinition } from './game-definition.js';
import {
  assertImagesFit,
  createRoomImage,
  MAX_IMAGE_BYTES,
  MAX_ROOM_IMAGE_BYTES,
} from './room-image.js';
import { Room } from './room.js';

const now = new Date('2026-12-29T12:00:00.000Z');
const guest = (id: string) => ({ guestId: id, name: id });
const boardImage = { boardImageKey: 'board', boardImageRatio: 0.7 };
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

describe('Imagens da sala', () => {
  it('lista uma vez cada imagem dos instrumentos ligados', () => {
    const game = aGame(boardImage);
    const cards = game.cards.map((card) => ({ ...card, imageKey: 'same' }));
    const pieces = game.pieces.map((piece) => ({ ...piece, imageKey: 'p' }));
    const full = { ...game, cards, pieces };
    expect(gameImageKeys(full)).toEqual(['board', 'same', 'p']);
    expect(
      gameImageKeys({ ...full, hasPieces: false, mainInstrument: 'CARDS' }),
    ).toEqual(['same']);
  });

  it('sala criada antes das imagens continua valendo', () => {
    const old: Partial<GameDefinition> = { ...aGame() };
    delete (old as { boardImageKey?: unknown }).boardImageKey;
    expect(gameImageKeys(old as GameDefinition)).toEqual([]);
  });

  it('BR-011: tabuleiro por imagem dispensa casas, mas exige a proporção', () => {
    const noGrid = { boardColumns: null, boardRows: null };
    expect(() => aRoom({ ...boardImage, ...noGrid })).not.toThrow();
    expect(() =>
      aRoom({ ...boardImage, ...noGrid, boardImageRatio: null }),
    ).toThrow(InvalidGameDefinitionError);
  });

  it('BR-011: no máximo 200 imagens', () => {
    const [card] = aGame().cards;
    const cards = Array.from({ length: 201 }, (_, i) => ({
      ...card,
      key: `${i}`,
      imageKey: `${i}`,
    }));
    expect(() => aRoom({ cards })).toThrow(InvalidGameDefinitionError);
    expect(() => aRoom({ cards: cards.slice(1) })).not.toThrow();
  });

  it('BR-004, BR-005 e BR-028: só o anfitrião, na espera, imagem do jogo', () => {
    const room = aRoom(boardImage);
    room.join(guest('bia'), now);
    expect(() => room.assertCanAddImage('bia', 'board')).toThrow(HostOnlyError);
    expect(() => room.assertCanAddImage('ana', 'outra')).toThrow(
      ImageNotFoundError,
    );
    expect(() => room.assertCanAddImage('ana', 'board')).not.toThrow();
    room.start('ana', 'match', now);
    expect(() => room.assertCanAddImage('ana', 'board')).toThrow(
      RoomAlreadyStartedError,
    );
  });

  it('BR-029: reconhece PNG, JPEG e WebP pelo conteúdo', () => {
    const webp = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')];
    expect(createRoomImage('a', aPng()).type).toBe('PNG');
    expect(
      createRoomImage('a', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])).type,
    ).toBe('JPEG');
    expect(createRoomImage('a', Uint8Array.from(webp)).type).toBe('WEBP');
    for (const content of [
      new Uint8Array(),
      Buffer.from('<svg onload="alert(1)"/>'),
      Buffer.from('GIF89a'),
      Buffer.from('RIFF0000WAVE'),
      aPng(MAX_IMAGE_BYTES + 1),
    ]) {
      expect(() => createRoomImage('a', content)).toThrow(InvalidImageError);
    }
    expect(createRoomImage('a', aPng(MAX_IMAGE_BYTES)).sizeBytes).toBe(
      MAX_IMAGE_BYTES,
    );
  });

  it('BR-030: soma até 20 MB, sem contar duas vezes a que foi trocada', () => {
    const image = (key: string, sizeBytes: number) =>
      ({ key, type: 'PNG', sizeBytes }) as const;
    const full = [image('a', MAX_ROOM_IMAGE_BYTES - 10), image('b', 10)];
    expect(() => assertImagesFit(full, image('b', 10))).not.toThrow();
    expect(() => assertImagesFit(full, image('b', 11))).toThrow(
      ImagesTooLargeError,
    );
    expect(() => assertImagesFit(full, image('c', 1))).toThrow(
      ImagesTooLargeError,
    );
  });
});
