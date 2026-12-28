import type { GameDefinition } from '../entities/game-definition.js';
import type {
  ActionType,
  CardInstance,
  MatchActionData,
  MatchEvent,
  MatchEventData,
  MatchPlayer,
  MatchState,
} from '../entities/match-state.js';
import {
  EmptyDeckError,
  FieldAccessDeniedError,
  InstrumentOffError,
  InvalidPayloadError,
  InvalidTargetError,
  NotCooperativeError,
  NotYourTurnError,
  PassNotAllowedError,
  PieceOutOfStockError,
  PlayerOutError,
  PrivateOffError,
} from '../errors/match.errors.js';
import { shuffle, type Randomness } from './randomness.js';

export interface ActionContext {
  readonly game: GameDefinition;
  readonly seatNumber: number;
  readonly hostSeatNumber: number;
  readonly connectedSeats: ReadonlySet<number>;
  readonly now: Date;
  readonly random: Randomness;
}

/** Altera `state`, que já é uma cópia, e devolve o que vai para o evento. */
type ActionHandler = (
  state: MatchState,
  data: MatchActionData,
  context: ActionContext,
) => MatchEventData;

type UndoPolicy = 'always' | 'never' | 'if_face_up';

interface ActionRule {
  readonly isAvailable: (game: GameDefinition) => boolean;
  readonly isTurnBound: boolean;
  readonly undo: UndoPolicy;
  readonly apply: ActionHandler;
}

// ---- Busca e conferência

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new InvalidPayloadError();
  return value;
}

export function playerAt(state: MatchState, seatNumber: number): MatchPlayer {
  const player = state.players.find((p) => p.seatNumber === seatNumber);
  if (!player) throw new InvalidTargetError();
  return player;
}

/** Jogador que ainda não saiu. */
export function activePlayerAt(
  state: MatchState,
  seatNumber: number,
): MatchPlayer {
  const player = playerAt(state, seatNumber);
  if (player.exitOrder !== null) throw new InvalidTargetError();
  return player;
}

function takeById<K extends string, T extends Record<K, string>>(
  list: T[],
  key: K,
  id: string | null | undefined,
): T {
  const wanted = required(id);
  const index = list.findIndex((item) => item[key] === wanted);
  if (index < 0) throw new InvalidTargetError();
  return list.splice(index, 1)[0];
}

const takeFromHand = (
  state: MatchState,
  data: MatchActionData,
  { seatNumber }: ActionContext,
): CardInstance =>
  takeById(playerAt(state, seatNumber).hand, 'cardId', data.cardId);

/** Carta virada muda de identificador, para não ser rastreada (RT-008). */
const asCard = (
  { cardId, cardKey }: CardInstance,
  isHidden: boolean,
  random: Randomness,
): CardInstance => ({ cardId: isHidden ? random.id() : cardId, cardKey });

// ---- Vez e saída

function nextActiveSeat(state: MatchState, from: number): number | null {
  const active = state.players
    .filter((player) => player.exitOrder === null)
    .map((player) => player.seatNumber)
    .sort((a, b) => a - b);
  return active.find((seat) => seat > from) ?? active[0] ?? null;
}

function advanceTurn(state: MatchState): void {
  const current = state.currentSeatNumber;
  if (current === null) return;
  const next = nextActiveSeat(state, current);
  state.currentSeatNumber = next;
  if (next === null) return;
  state.turnNumber += 1;
  if (next <= current) state.round += 1;
}

function settleExit(
  state: MatchState,
  game: GameDefinition,
  exited: number,
): void {
  const remaining = state.players.filter((p) => p.exitOrder === null);
  if (game.mode === 'COOPERATIVE') {
    if (game.lossCondition === 'ANY_OUT' || remaining.length === 0) {
      state.groupResult = 'LOST';
    }
    return;
  }
  if (game.winCondition === 'FIRST_OUT') state.winnerSeatNumber = exited;
  if (game.winCondition === 'FIRST_OUT_LOSES') state.loserSeatNumber = exited;
  if (game.winCondition === 'LAST_STANDING' && remaining.length === 1) {
    state.winnerSeatNumber = remaining[0].seatNumber;
  }
}

export const isFinished = (state: MatchState): boolean =>
  state.winnerSeatNumber !== null ||
  state.loserSeatNumber !== null ||
  state.groupResult !== null;

/** Usada pela ação `exit` e pela remoção feita pelo anfitrião. */
export function exitPlayer(
  state: MatchState,
  game: GameDefinition,
  seatNumber: number,
): void {
  const player = playerAt(state, seatNumber);
  player.exitOrder =
    state.players.filter((p) => p.exitOrder !== null).length + 1;
  state.discard.push(...player.hand);
  player.hand = [];
  settleExit(state, game, seatNumber);
  if (state.currentSeatNumber === seatNumber && !isFinished(state)) {
    advanceTurn(state);
  }
}

// ---- Cartas

const draw: ActionHandler = (state, { count }, { seatNumber }) => {
  if (state.deck.length === 0) throw new EmptyDeckError();
  const cards = state.deck.splice(0, count ?? 1);
  playerAt(state, seatNumber).hand.push(...cards);
  return {
    count: cards.length,
    cardKey: cards.length === 1 ? cards[0].cardKey : null,
  };
};

const flip: ActionHandler = (state, _data, { seatNumber }) => {
  const card = state.deck.shift();
  if (!card) throw new EmptyDeckError();
  state.table.push({ ...card, seatNumber, isFaceDown: false });
  return { ...card, isFaceDown: false };
};

const play: ActionHandler = (state, data, context) => {
  const isFaceDown = data.isFaceDown ?? false;
  const card = asCard(
    takeFromHand(state, data, context),
    isFaceDown,
    context.random,
  );
  state.table.push({ ...card, seatNumber: context.seatNumber, isFaceDown });
  return { ...card, isFaceDown };
};

const disc: ActionHandler = (state, data, context) => {
  const card = takeFromHand(state, data, context);
  state.discard.push(card);
  return { ...card };
};

const back: ActionHandler = (state, data, context) => {
  const card = takeFromHand(state, data, context);
  state.deck.push(card);
  return { ...card };
};

const give: ActionHandler = (state, data, context) => {
  const targetSeatNumber = required(data.targetSeatNumber);
  if (targetSeatNumber === context.seatNumber) throw new InvalidTargetError();
  const target = activePlayerAt(state, targetSeatNumber);
  const card = takeFromHand(state, data, context);
  target.hand.push(card);
  return { ...card, targetSeatNumber };
};

const tpick: ActionHandler = (state, data, { seatNumber, random }) => {
  const taken = takeById(state.table, 'cardId', data.cardId);
  const card = asCard(taken, taken.isFaceDown, random);
  playerAt(state, seatNumber).hand.push(card);
  return { ...card, isFaceDown: taken.isFaceDown };
};

const tdisc: ActionHandler = (state, data, { random }) => {
  const taken = takeById(state.table, 'cardId', data.cardId);
  const card = asCard(taken, taken.isFaceDown, random);
  state.discard.push(card);
  return { ...card, isFaceDown: taken.isFaceDown };
};

const tflip: ActionHandler = (state, data, { random }) => {
  const cardId = required(data.cardId);
  const index = state.table.findIndex((card) => card.cardId === cardId);
  if (index < 0) throw new InvalidTargetError();
  const isFaceDown = !state.table[index].isFaceDown;
  const card = asCard(state.table[index], isFaceDown, random);
  state.table[index] = { ...state.table[index], ...card, isFaceDown };
  return { ...card, isFaceDown };
};

const tclear: ActionHandler = (state, _data, { random }) => {
  const cards = state.table.splice(0);
  state.discard.push(
    ...cards.map((card) => asCard(card, card.isFaceDown, random)),
  );
  return {
    count: cards.length,
    isFaceDown: cards.some((card) => card.isFaceDown),
  };
};

const dpick: ActionHandler = (state, _data, { seatNumber }) => {
  const card = state.discard.pop();
  if (!card) throw new InvalidTargetError();
  playerAt(state, seatNumber).hand.push(card);
  return { ...card };
};

const mix: ActionHandler = (state, data, { random }) => {
  const includesDiscard = data.includesDiscard ?? false;
  const cards = includesDiscard
    ? [...state.deck, ...state.discard.splice(0)]
    : state.deck;
  state.deck = shuffle(cards, random).map((card) => asCard(card, true, random));
  return {
    includesDiscard,
    count: state.deck.length,
    deckOrder: state.deck.map((card) => card.cardId),
  };
};

// ---- Mesa

const put: ActionHandler = (state, data, { game, random }) => {
  const pieceKey = required(data.pieceKey);
  const position = { x: required(data.x), y: required(data.y) };
  const model = game.pieces.find((piece) => piece.key === pieceKey);
  if (!model) throw new InvalidTargetError();
  const placed = state.pieces.filter((p) => p.pieceKey === pieceKey).length;
  if (model.quantity > 0 && placed >= model.quantity) {
    throw new PieceOutOfStockError();
  }
  const piece = { pieceId: random.id(), pieceKey, ...position, rotation: 0 };
  state.pieces.push(piece);
  return { pieceId: piece.pieceId, pieceKey, ...position };
};

const move: ActionHandler = (state, data) => {
  const position = { x: required(data.x), y: required(data.y) };
  const piece = takeById(state.pieces, 'pieceId', data.pieceId);
  state.pieces.push({ ...piece, ...position });
  return { pieceId: piece.pieceId, pieceKey: piece.pieceKey, ...position };
};

const rot: ActionHandler = (state, data) => {
  const pieceId = required(data.pieceId);
  const index = state.pieces.findIndex((piece) => piece.pieceId === pieceId);
  if (index < 0) throw new InvalidTargetError();
  const piece = state.pieces[index];
  state.pieces[index] = { ...piece, rotation: (piece.rotation + 45) % 360 };
  return { pieceId, pieceKey: piece.pieceKey };
};

const rm: ActionHandler = (state, data) => {
  const piece = takeById(state.pieces, 'pieceId', data.pieceId);
  return { pieceId: piece.pieceId, pieceKey: piece.pieceKey };
};

const roll: ActionHandler = (state, _data, { game, random }) => {
  const sides = game.diceSides ?? 6;
  state.dice = Array.from(
    { length: game.diceCount ?? 1 },
    () => random.int(sides) + 1,
  );
  return { dice: state.dice };
};

const time: ActionHandler = (state, _data, { game, now }) => {
  const isRunning =
    state.timerEndsAt !== null && new Date(state.timerEndsAt) > now;
  state.timerEndsAt = isRunning
    ? null
    : new Date(now.getTime() + (game.timerSeconds ?? 0) * 1000).toISOString();
  return { timerEndsAt: state.timerEndsAt };
};

// ---- Partida

const pass: ActionHandler = (state, { targetSeatNumber }, context) => {
  if (!isPassForAnother({ targetSeatNumber }, context.seatNumber)) {
    advanceTurn(state);
    return {};
  }
  const target = activePlayerAt(state, required(targetSeatNumber));
  if (target.seatNumber !== state.currentSeatNumber) {
    throw new InvalidTargetError();
  }
  if (context.connectedSeats.has(target.seatNumber)) {
    throw new PassNotAllowedError();
  }
  advanceTurn(state);
  return { targetSeatNumber };
};

const field: ActionHandler = (state, data, { game, seatNumber }) => {
  const fieldKey = required(data.fieldKey);
  const value = required(data.value);
  const definition = game.playerFields.find(({ key }) => key === fieldKey);
  const target = activePlayerAt(state, data.targetSeatNumber ?? seatNumber);
  const current = target.fieldValues.find((v) => v.fieldKey === fieldKey);
  if (!definition || !current) throw new InvalidTargetError();
  if (!definition.isPublic && target.seatNumber !== seatNumber) {
    throw new FieldAccessDeniedError();
  }
  if (
    definition.isNumeric &&
    (value.trim() === '' || !Number.isFinite(Number(value)))
  ) {
    throw new InvalidPayloadError();
  }
  current.value = value;
  return { fieldKey, value, targetSeatNumber: target.seatNumber };
};

const exit: ActionHandler = (state, _data, { game, seatNumber }) => {
  exitPlayer(state, game, seatNumber);
  return {};
};

const msg: ActionHandler = (state, data, { game, seatNumber }) => {
  const text = required(data.text).trim();
  if (text === '') throw new InvalidPayloadError();
  const targetSeatNumber = data.targetSeatNumber ?? null;
  if (targetSeatNumber !== null) {
    if (!game.allowsPrivateMessages) throw new PrivateOffError();
    if (targetSeatNumber === seatNumber) throw new InvalidTargetError();
    activePlayerAt(state, targetSeatNumber);
  }
  state.messages.push({ seatNumber, targetSeatNumber, text });
  return { text, targetSeatNumber };
};

const gfim: ActionHandler = (state, data) => {
  state.groupResult = required(data.result);
  return { result: state.groupResult };
};

// ---- Tabela `realtime.actions` do contrato

type Availability = (game: GameDefinition) => boolean;
const cards: Availability = (game) => game.hasCards;
const pieces: Availability = (game) => game.hasPieces;
const always: Availability = () => true;

const rule = (
  isAvailable: Availability,
  undo: UndoPolicy,
  apply: ActionHandler,
  isTurnBound = true,
): ActionRule => ({ isAvailable, isTurnBound, undo, apply });

const ACTIONS: Record<ActionType, ActionRule> = {
  draw: rule(cards, 'never', draw),
  flip: rule(cards, 'never', flip),
  play: rule(cards, 'always', play),
  disc: rule(cards, 'always', disc),
  back: rule(cards, 'always', back),
  give: rule(cards, 'never', give),
  tpick: rule(cards, 'if_face_up', tpick),
  tdisc: rule(cards, 'if_face_up', tdisc),
  tflip: rule(cards, 'if_face_up', tflip),
  tclear: rule(cards, 'if_face_up', tclear),
  dpick: rule(cards, 'always', dpick),
  mix: rule(cards, 'never', mix),
  put: rule(pieces, 'always', put),
  move: rule(pieces, 'always', move),
  rot: rule(pieces, 'always', rot),
  rm: rule(pieces, 'always', rm),
  roll: rule((game) => game.hasDice, 'never', roll),
  time: rule((game) => game.hasTimer, 'always', time),
  pass: rule((game) => game.hasTurns, 'always', pass),
  field: rule(always, 'always', field, false),
  exit: rule(always, 'never', exit, false),
  msg: rule((game) => game.mainInstrument === 'COMMUNICATION', 'always', msg),
  gfim: rule(always, 'never', gfim, false),
};

export const isPassForAnother = (
  { targetSeatNumber }: Pick<MatchActionData, 'targetSeatNumber'>,
  seatNumber: number,
): boolean =>
  targetSeatNumber !== null &&
  targetSeatNumber !== undefined &&
  targetSeatNumber !== seatNumber;

/** Quem saiu não age, o instrumento está ligado e é a vez dele. */
export function assertCanAct(
  state: MatchState,
  type: ActionType,
  { game, seatNumber }: Pick<ActionContext, 'game' | 'seatNumber'>,
): void {
  if (playerAt(state, seatNumber).exitOrder !== null) {
    throw new PlayerOutError();
  }
  assertAvailable(type, game);
  if (
    game.hasTurns &&
    ACTIONS[type].isTurnBound &&
    state.currentSeatNumber !== seatNumber
  ) {
    throw new NotYourTurnError();
  }
}

function assertAvailable(type: ActionType, game: GameDefinition): void {
  if (type === 'gfim' && game.mode !== 'COOPERATIVE') {
    throw new NotCooperativeError();
  }
  if (!ACTIONS[type].isAvailable(game)) throw new InstrumentOffError();
}

export interface AppliedAction {
  readonly state: MatchState;
  readonly data: MatchEventData;
}

export function applyAction(
  state: MatchState,
  type: ActionType,
  data: MatchActionData,
  context: ActionContext,
): AppliedAction {
  if (type === 'pass' && isPassForAnother(data, context.seatNumber)) {
    // O anfitrião passa a vez de quem caiu mesmo fora da vez ou da partida.
    assertAvailable(type, context.game);
    if (context.seatNumber !== context.hostSeatNumber) {
      throw new PassNotAllowedError();
    }
  } else {
    assertCanAct(state, type, context);
  }
  const next = structuredClone(state);
  return { state: next, data: ACTIONS[type].apply(next, data, context) };
}

/** Coluna `undo` de `realtime.actions`. */
export function isUndoable({
  type,
  data,
}: Pick<MatchEvent, 'type' | 'data'>): boolean {
  const { undo } = ACTIONS[type];
  if (undo !== 'if_face_up') return undo === 'always';
  // Em `tflip`, `isFaceDown` é como a carta ficou. Nas outras, como estava.
  return type === 'tflip' ? data.isFaceDown === true : !data.isFaceDown;
}
