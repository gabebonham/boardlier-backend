import { aGame } from '../../../../../test/support/game.js';
import { MatchDriver } from '../../../../../test/support/match.js';
import {
  EmptyDeckError,
  FieldAccessDeniedError,
  InstrumentOffError,
  InvalidPayloadError,
  InvalidTargetError,
  MatchFinishedError,
  NotCooperativeError,
  NotYourTurnError,
  PassNotAllowedError,
  PieceOutOfStockError,
  PlayerOutError,
  PrivateOffError,
  UndoNotAllowedError,
} from '../errors/match.errors.js';
import type { GameDefinition } from './game-definition.js';

const free = (overrides: Partial<GameDefinition> = {}, players = 3) =>
  new MatchDriver(aGame({ hasTurns: false, ...overrides }), players);

describe('Match: começo', () => {
  it('distribui a mão, os dados e as peças iniciais', () => {
    const { match } = new MatchDriver();
    expect(match.state.players.map((p) => p.hand.length)).toEqual([3, 3, 3]);
    expect(match.state.deck).toHaveLength(21);
    expect(match.state.pieces).toMatchObject([{ pieceKey: 'pawn', y: 20.5 }]);
    expect(match.state.currentSeatNumber).toBe(1);
  });

  it('ignora cartas e peças de instrumento desligado', () => {
    const { match } = free({ hasCards: false, hasPieces: false });
    expect(match.state.deck).toEqual([]);
    expect(match.state.pieces).toEqual([]);
    expect(match.state.currentSeatNumber).toBeNull();
  });
});

describe('Match: quem pode agir', () => {
  it('BR-014: partida encerrada não aceita jogada nem desfazer', () => {
    const d = free({}, 2);
    d.act(1, 'exit');
    expect(d.match.status).toBe('FINISHED');
    expect(() => d.act(2, 'roll')).toThrow(MatchFinishedError);
    expect(() => d.undo(2)).toThrow(MatchFinishedError);
    expect(() => d.remove(2)).toThrow(MatchFinishedError);
  });

  it('BR-015: quem saiu não age', () => {
    const d = free();
    d.act(1, 'exit');
    expect(() => d.act(1, 'roll')).toThrow(PlayerOutError);
    expect(() => d.undo(1)).toThrow(PlayerOutError);
    expect(() => d.remove(1)).toThrow(PlayerOutError);
  });

  it('BR-016: só quem está na vez age, menos field e exit', () => {
    const d = new MatchDriver();
    expect(() => d.act(2, 'draw')).toThrow(NotYourTurnError);
    d.act(2, 'field', { fieldKey: 'life', value: '9' });
    d.act(3, 'exit');
    expect(d.match.seq).toBe(2);
  });

  it('BR-020: instrumento desligado', () => {
    const d = free({ hasDice: false, hasPieces: false, hasTimer: false });
    expect(() => d.act(1, 'roll')).toThrow(InstrumentOffError);
    expect(() => d.act(1, 'time')).toThrow(InstrumentOffError);
    expect(() => d.act(1, 'pass')).toThrow(InstrumentOffError);
    expect(() => d.act(1, 'msg', { text: 'oi' })).toThrow(InstrumentOffError);
    expect(() => d.act(1, 'put', { pieceKey: 'pawn', x: 1, y: 1 })).toThrow(
      InstrumentOffError,
    );
  });

  it('jogada recusada não muda o seq nem o estado', () => {
    const d = new MatchDriver();
    const before = structuredClone(d.match.state);
    expect(() => d.act(1, 'give', { targetSeatNumber: 2 })).toThrow(
      InvalidPayloadError,
    );
    expect(d.match.seq).toBe(0);
    expect(d.match.state).toEqual(before);
  });
});

describe('Match: vez', () => {
  it('dá a volta, conta rodada e pula quem saiu', () => {
    const d = new MatchDriver();
    d.act(2, 'exit');
    d.act(1, 'pass');
    expect(d.match.state.currentSeatNumber).toBe(3);
    d.act(3, 'pass');
    expect(d.match.state).toMatchObject({
      currentSeatNumber: 1,
      round: 2,
      turnNumber: 3,
    });
  });

  it('sair na própria vez passa a vez', () => {
    const d = new MatchDriver();
    d.act(1, 'exit');
    expect(d.match.state.currentSeatNumber).toBe(2);
    expect(d.match.state.discard).toHaveLength(3);
  });

  it('BR-023: o anfitrião passa a vez só de quem está desconectado', () => {
    const d = new MatchDriver();
    d.act(1, 'pass');
    expect(() => d.act(1, 'pass', { targetSeatNumber: 2 })).toThrow(
      PassNotAllowedError,
    );
    d.connected.delete(2);
    expect(() => d.act(3, 'pass', { targetSeatNumber: 2 })).toThrow(
      PassNotAllowedError,
    );
    expect(() => d.act(1, 'pass', { targetSeatNumber: 3 })).toThrow(
      InvalidTargetError,
    );
    d.act(1, 'pass', { targetSeatNumber: 2 });
    expect(d.match.state.currentSeatNumber).toBe(3);
  });

  it('BR-015 e BR-023: o anfitrião que saiu ainda passa a vez, e só isso', () => {
    const d = new MatchDriver();
    d.act(1, 'exit');
    d.connected.delete(2);
    d.act(1, 'pass', { targetSeatNumber: 2 });
    expect(d.match.state.currentSeatNumber).toBe(3);
    expect(() => d.act(1, 'pass')).toThrow(PlayerOutError);
  });
});

describe('Match: fim', () => {
  it.each([
    ['FIRST_OUT', 'exit', { winnerSeatNumber: 2, loserSeatNumber: null }],
    ['FIRST_OUT', 'remove', { winnerSeatNumber: 2, loserSeatNumber: null }],
    ['FIRST_OUT_LOSES', 'exit', { winnerSeatNumber: null, loserSeatNumber: 2 }],
    [
      'FIRST_OUT_LOSES',
      'remove',
      { winnerSeatNumber: null, loserSeatNumber: 2 },
    ],
  ] as const)(
    '%s encerra na primeira saída (%s)',
    (winCondition, how, result) => {
      const d = new MatchDriver(aGame({ winCondition }));
      if (how === 'exit') d.act(2, 'exit');
      else d.remove(2);
      expect(d.match.status).toBe('FINISHED');
      expect(d.view(1)).toMatchObject({ ...result, status: 'FINISHED' });
    },
  );

  it('LAST_STANDING: vence quem sobrar', () => {
    const d = new MatchDriver();
    d.act(1, 'exit');
    expect(d.match.status).toBe('ACTIVE');
    d.remove(3);
    expect(d.match.state.winnerSeatNumber).toBe(2);
    expect(d.match.state.players.map((p) => p.exitOrder)).toEqual([1, null, 2]);
  });

  it('cooperativo: ANY_OUT perde na primeira saída, ALL_OUT só na última', () => {
    const coop = { mode: 'COOPERATIVE', winCondition: null } as const;
    const any = free({ ...coop, lossCondition: 'ANY_OUT' });
    any.act(1, 'exit');
    expect(any.match.state.groupResult).toBe('LOST');

    const all = new MatchDriver(
      aGame({ ...coop, lossCondition: 'ALL_OUT' }),
      2,
    );
    all.act(1, 'exit');
    all.act(2, 'pass');
    expect(all.match.state).toMatchObject({ currentSeatNumber: 2, round: 2 });
    all.act(2, 'exit');
    expect(all.match.state.groupResult).toBe('LOST');
  });

  it('BR-024: só o cooperativo registra o resultado, mesmo fora da vez', () => {
    expect(() => new MatchDriver().act(1, 'gfim', { result: 'WON' })).toThrow(
      NotCooperativeError,
    );
    const d = new MatchDriver(
      aGame({ mode: 'COOPERATIVE', lossCondition: 'ALL_OUT' }),
    );
    d.act(3, 'gfim', { result: 'WON' });
    expect(d.match.status).toBe('FINISHED');
  });
});

describe('Match: cartas', () => {
  it('BR-017: carta da mão de outro ou jogador que saiu', () => {
    const d = free();
    const [theirs] = d.hand(2);
    expect(() => d.act(1, 'play', { cardId: theirs.cardId })).toThrow(
      InvalidTargetError,
    );
    const [{ cardId }] = d.hand(1);
    expect(() => d.act(1, 'give', { cardId, targetSeatNumber: 1 })).toThrow(
      InvalidTargetError,
    );
    d.act(3, 'exit');
    expect(() => d.act(1, 'give', { cardId, targetSeatNumber: 3 })).toThrow(
      InvalidTargetError,
    );
  });

  it('BR-018: compra o que resta e depois recusa', () => {
    const d = free();
    d.act(1, 'draw', { count: 100 });
    expect(d.hand(1)).toHaveLength(24);
    expect(() => d.act(1, 'draw')).toThrow(EmptyDeckError);
    expect(() => d.act(1, 'flip')).toThrow(EmptyDeckError);
  });

  it('descarte vazio é InvalidTarget', () => {
    expect(() => free().act(1, 'dpick')).toThrow(InvalidTargetError);
  });

  it('RT-008: o cardId muda ao virar, ao sair virada e ao embaralhar', () => {
    const d = free();
    const [{ cardId, cardKey }] = d.hand(1);
    d.act(1, 'play', { cardId, isFaceDown: true });
    const [onTable] = d.match.state.table;
    expect(onTable.cardKey).toBe(cardKey);
    expect(onTable.cardId).not.toBe(cardId);

    d.act(2, 'tpick', { cardId: onTable.cardId });
    expect(d.hand(2).at(-1)?.cardKey).toBe(cardKey);
    expect(d.hand(2).at(-1)?.cardId).not.toBe(onTable.cardId);

    const before = new Set(d.match.state.deck.map((card) => card.cardId));
    d.act(1, 'mix');
    expect(d.match.state.deck.some((card) => before.has(card.cardId))).toBe(
      false,
    );
  });

  it('devolve ao fundo, vira, limpa a mesa e embaralha com o descarte', () => {
    const d = free();
    const [{ cardId }] = d.hand(1);
    d.act(1, 'back', { cardId });
    expect(d.match.state.deck.at(-1)?.cardId).toBe(cardId);
    d.act(1, 'flip');
    d.act(1, 'tflip', { cardId: d.match.state.table[0].cardId });
    expect(d.match.state.table[0].isFaceDown).toBe(true);
    d.act(1, 'tclear');
    expect(d.match.state.discard).toHaveLength(1);
    d.act(1, 'mix', { includesDiscard: true });
    expect(d.match.state.discard).toEqual([]);
    expect(d.match.state.deck).toHaveLength(22);
  });
});

describe('Match: mesa', () => {
  it('BR-019: respeita a quantidade, e a livre não tem limite', () => {
    const d = free();
    d.act(1, 'put', { pieceKey: 'pawn', x: 1, y: 2 });
    expect(() => d.act(1, 'put', { pieceKey: 'pawn', x: 1, y: 2 })).toThrow(
      PieceOutOfStockError,
    );
    for (let i = 0; i < 5; i += 1) {
      d.act(1, 'put', { pieceKey: 'free', x: i, y: 0 });
    }
    expect(d.match.state.pieces).toHaveLength(7);
  });

  it('mover põe por cima, girar soma 45 e tirar remove', () => {
    const d = free();
    const [{ pieceId }] = d.match.state.pieces;
    d.act(1, 'put', { pieceKey: 'free', x: 0, y: 0 });
    d.act(1, 'move', { pieceId, x: 33.3, y: 50 });
    d.act(1, 'rot', { pieceId });
    expect(d.match.state.pieces.at(-1)).toEqual({
      pieceId,
      pieceKey: 'pawn',
      x: 33.3,
      y: 50,
      rotation: 45,
    });
    d.act(1, 'rm', { pieceId });
    expect(() => d.act(1, 'rot', { pieceId })).toThrow(InvalidTargetError);
  });

  it('rola dentro dos lados', () => {
    const d = free();
    d.act(1, 'roll');
    expect(d.match.state.dice).toHaveLength(2);
    expect(d.match.state.dice.every((v) => v >= 1 && v <= 6)).toBe(true);
  });

  it('RT-014: a ampulheta para se corre, e recomeça se venceu', () => {
    const d = free();
    d.act(1, 'time');
    expect(d.match.state.timerEndsAt).toBe('2026-12-28T12:01:00.000Z');
    d.act(1, 'time');
    expect(d.match.state.timerEndsAt).toBeNull();
    d.act(1, 'time');
    d.now = new Date('2026-12-28T13:00:00.000Z');
    d.act(1, 'time');
    expect(d.match.state.timerEndsAt).toBe('2026-12-28T13:01:00.000Z');
  });
});

describe('Match: dados e mensagens', () => {
  it('BR-022: o privado é só do dono, o público é de todos', () => {
    const d = free();
    d.act(1, 'field', { fieldKey: 'life', value: '3', targetSeatNumber: 2 });
    expect(d.match.state.players[1].fieldValues[0].value).toBe('3');
    expect(() =>
      d.act(1, 'field', { fieldKey: 'goal', value: 'x', targetSeatNumber: 2 }),
    ).toThrow(FieldAccessDeniedError);
    expect(() => d.act(1, 'field', { fieldKey: 'life', value: 'abc' })).toThrow(
      InvalidPayloadError,
    );
  });

  it('BR-025: privada exige a opção do jogo', () => {
    const d = free({
      mainInstrument: 'COMMUNICATION',
      allowsPrivateMessages: false,
    });
    d.act(1, 'msg', { text: 'para todos' });
    expect(() =>
      d.act(1, 'msg', { text: 'psiu', targetSeatNumber: 2 }),
    ).toThrow(PrivateOffError);
  });
});

describe('Match: desfazer (BR-021)', () => {
  it('volta o estado, soma 1 ao seq e some da lista', () => {
    const d = free();
    const before = d.match.state;
    d.act(1, 'disc', { cardId: d.hand(1)[0].cardId });
    expect(d.view(1).canUndo).toBe(true);
    expect(d.view(2).canUndo).toBe(false);
    d.undo(1);
    expect(d.match.state).toEqual(before);
    expect(d.match.seq).toBe(2);
    expect(d.match.recentEvents.at(-1)).toMatchObject({
      undoneSeq: 1,
      type: 'disc',
    });
    expect(d.view(1)).toMatchObject({ recentActions: [], lastAction: null });
    expect(() => d.undo(1)).toThrow(UndoNotAllowedError);
  });

  it('recusa a de outro e a que já teve resposta', () => {
    const d = free();
    d.act(1, 'time');
    expect(() => d.undo(2)).toThrow(UndoNotAllowedError);
    d.act(2, 'time');
    expect(() => d.undo(1)).toThrow(UndoNotAllowedError);
  });

  it('recusa comprar, virar, dar, embaralhar e rolar', () => {
    const d = free();
    const { cardId } = d.hand(1)[0];
    const actions = [
      () => d.act(1, 'draw'),
      () => d.act(1, 'flip'),
      () => d.act(1, 'give', { cardId, targetSeatNumber: 2 }),
      () => d.act(1, 'mix'),
      () => d.act(1, 'roll'),
    ];
    for (const action of actions) {
      action();
      expect(d.view(1).canUndo).toBe(false);
    }
  });

  it.each(['tpick', 'tdisc', 'tflip', 'tclear'] as const)(
    '%s só é desfeita se nenhuma carta estava virada',
    (type) => {
      for (const isFaceDown of [false, true]) {
        const d = free();
        d.act(1, 'play', { cardId: d.hand(1)[0].cardId, isFaceDown });
        d.act(1, type, { cardId: d.match.state.table[0].cardId });
        expect(d.view(1).canUndo).toBe(!isFaceDown);
      }
    },
  );
});
