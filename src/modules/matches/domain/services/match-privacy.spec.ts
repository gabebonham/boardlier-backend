import { aGame } from '../../../../../test/support/game.js';
import {
  MatchDriver,
  SeededRandom,
} from '../../../../../test/support/match.js';
import { DomainError } from '../../../../shared/domain/domain-error.js';
import type { GameDefinition } from '../entities/game-definition.js';
import {
  ACTION_TYPES,
  type ActionType,
  type MatchActionData,
  type MatchState,
} from '../entities/match-state.js';

const MATCHES = 120;
const ACTIONS_PER_MATCH = 120;

const allCards = (state: MatchState) => [
  ...state.deck,
  ...state.discard,
  ...state.table,
  ...state.players.flatMap((player) => player.hand),
];

/** Pedido qualquer, muitas vezes inválido, como um cliente mal-intencionado. */
function randomData(
  d: MatchDriver,
  pick: SeededRandom,
  type: ActionType,
  secrets: Map<string, number[]>,
): MatchActionData {
  const { state } = d.match;
  const seat = (state.currentSeatNumber ?? 1) - 1;
  const source = type.startsWith('t') ? state.table : state.players[seat].hand;
  const targetSeatNumber = pick.int(2) ? pick.int(d.players) + 1 : null;
  const word = `segredo-${d.match.seq}`;
  if (type === 'msg' || type === 'field') secrets.set(word, []);
  return {
    count: pick.int(3) + 1,
    cardId: source[pick.int(Math.max(1, source.length))]?.cardId,
    isFaceDown: pick.int(2) === 1,
    includesDiscard: pick.int(2) === 1,
    pieceId: state.pieces[0]?.pieceId,
    pieceKey: 'free',
    x: pick.int(100),
    y: pick.int(100),
    fieldKey: 'goal',
    value: word,
    text: word,
    result: 'WON',
    targetSeatNumber: type === 'pass' ? null : targetSeatNumber,
  };
}

/** Lista o que o assento recebeu e não podia ver. */
function findLeaks(
  d: MatchDriver,
  seat: number,
  words: Map<string, number[]>,
): string[] {
  const { game } = d;
  const { state } = d.match;
  const view = d.view(seat);
  const { recentActions, lastAction, ...board } = view;
  const strings = (value: unknown) =>
    new Set(JSON.stringify(value).match(/"[^"]*"/g));
  const everything = strings(view);
  const onBoard = strings(board);
  const leaks: string[] = [];

  const hidden = [
    ...state.deck,
    ...state.discard.slice(0, -1),
    ...state.players
      .filter((p) => p.seatNumber !== seat && !game.isHandPublic)
      .flatMap((p) => p.hand),
  ];
  // Nenhum identificador de carta escondida aparece em lugar nenhum.
  for (const { cardId } of hidden) {
    if (everything.has(`"${cardId}"`)) leaks.push(`cardId ${cardId}`);
  }
  // Fora do histórico, só aparecem as cartas que o assento vê agora.
  const faceDown = state.table.filter((card) => card.isFaceDown);
  for (const { cardKey } of [...hidden, ...faceDown]) {
    if (onBoard.has(`"${cardKey}"`)) leaks.push(`cardKey ${cardKey}`);
  }

  // No histórico, a carta só aparece para quem a viu.
  if (lastAction !== (recentActions.at(-1) ?? null)) leaks.push('lastAction');
  for (const action of recentActions) {
    const { type, cardKey, isFaceDown, seatNumber, targetSeatNumber } = action;
    if (cardKey === null) continue;
    const isOnTable = type === 'play' || type === 'tflip';
    if (isOnTable && isFaceDown) leaks.push(`${type} virada`);
    if (game.isHandPublic) continue;
    const goesThroughHand =
      ['draw', 'back', 'give'].includes(type) ||
      (type === 'tpick' && isFaceDown);
    if (goesThroughHand && ![seatNumber, targetSeatNumber].includes(seat)) {
      leaks.push(`${type} de outro`);
    }
  }

  // Dado privado e mensagem privada: só para os envolvidos.
  for (const [word, readers] of words) {
    const canRead = readers.length === 0 || readers.includes(seat);
    if (!canRead && everything.has(`"${word}"`)) leaks.push(word);
  }
  return leaks;
}

function playRandomly(seed: number, overrides: Partial<GameDefinition>) {
  const game = aGame({
    ...overrides,
    lossCondition: 'ALL_OUT',
    hasTurns: seed % 2 === 0,
    initialHandSize: seed % 5,
  });
  const d = new MatchDriver(game, 2 + (seed % 3), seed);
  const pick = new SeededRandom(seed * 7919);
  const total = allCards(d.match.state).length;
  const words = new Map<string, number[]>();
  const accepted = new Set<string>();

  for (let i = 0; i < ACTIONS_PER_MATCH; i += 1) {
    const type = ACTION_TYPES[pick.int(ACTION_TYPES.length)];
    const seat = d.match.state.currentSeatNumber ?? pick.int(d.players) + 1;
    // Encerrar cedo demais deixaria o teste raso.
    if (['exit', 'gfim'].includes(type) && pick.int(12) > 0) continue;
    const seq = d.match.seq;
    const word = `segredo-${seq}`;
    try {
      if (pick.int(6) === 0) d.undo(seat);
      else {
        const data = randomData(d, pick, type, words);
        d.act(seat, type, data);
        accepted.add(type);
        const isPrivate = type === 'field' || data.targetSeatNumber !== null;
        if (words.has(word) && isPrivate) {
          words.set(word, [seat, data.targetSeatNumber ?? seat]);
        }
      }
      expect(d.match.seq).toBe(seq + 1);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      expect(d.match.seq).toBe(seq);
      words.delete(word);
    }

    // NF-010: nenhuma carta some nem se repete.
    const cards = allCards(d.match.state);
    expect([
      cards.length,
      new Set(cards.map((card) => card.cardKey)).size,
      new Set(cards.map((card) => card.cardId)).size,
    ]).toEqual([total, total, total]);
    expect(d.seats.flatMap((reader) => findLeaks(d, reader, words))).toEqual(
      [],
    );
  }
  return accepted;
}

describe('NF-008 e NF-010: vazamento e conservação em partidas aleatórias', () => {
  it.each<[string, Partial<GameDefinition>]>([
    [
      'cooperativo com conversa no centro',
      { mode: 'COOPERATIVE', mainInstrument: 'COMMUNICATION' },
    ],
    ['cada um por si', {}],
    ['mão pública', { isHandPublic: true }],
  ])('%s', (_name, overrides) => {
    const accepted = new Set<string>();
    for (let seed = 1; seed <= MATCHES; seed += 1) {
      playRandomly(seed, overrides).forEach((type) => accepted.add(type));
    }
    // Garante que o teste exercita quase tudo, e não só recusas.
    expect(accepted.size).toBeGreaterThanOrEqual(21);
  });

  it('carta virada é verso até para quem a jogou', () => {
    const d = new MatchDriver(aGame({ hasTurns: false }));
    const { cardId, cardKey } = d.hand(1)[0];
    d.act(1, 'play', { cardId, isFaceDown: true });
    const view = d.view(1);
    expect(view.table).toMatchObject([{ cardKey: null, isFaceDown: true }]);
    expect(view.lastAction?.cardKey).toBeNull();
    expect(JSON.stringify(view)).not.toContain(`"${cardKey}"`);
  });

  it('mensagem privada fica fora da lista de quem não participa', () => {
    const d = new MatchDriver(
      aGame({ mainInstrument: 'COMMUNICATION', hasTurns: false }),
    );
    d.act(1, 'msg', { text: 'psiu', targetSeatNumber: 2 });
    expect(d.view(1).messages).toHaveLength(1);
    expect(d.view(2).recentActions).toHaveLength(1);
    expect(d.view(3)).toMatchObject({
      messages: [],
      recentActions: [],
      lastAction: null,
      seq: 1,
    });
  });
});
