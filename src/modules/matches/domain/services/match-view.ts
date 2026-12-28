import type { GameDefinition } from '../entities/game-definition.js';
import type {
  ActionType,
  CardInstance,
  GroupResult,
  MatchEvent,
  MatchMessage,
  MatchPlayer,
  MatchState,
  MatchStatus,
  PieceInstance,
} from '../entities/match-state.js';

export interface PlayerFieldView {
  readonly fieldKey: string;
  readonly isHidden: boolean;
  readonly value: string | null;
}

export interface PlayerView {
  readonly seatNumber: number;
  readonly name: string;
  readonly exitOrder: number | null;
  readonly handCount: number;
  /** `null` = mão privada de outro jogador. */
  readonly hand: readonly CardInstance[] | null;
  readonly fieldValues: readonly PlayerFieldView[];
}

export interface TableCardView {
  readonly cardId: string;
  /** `null` = carta virada. */
  readonly cardKey: string | null;
  readonly seatNumber: number;
  readonly isFaceDown: boolean;
}

export interface ActionSummary {
  readonly seq: number;
  readonly turnNumber: number;
  readonly seatNumber: number;
  readonly type: ActionType;
  readonly targetSeatNumber: number | null;
  readonly count: number | null;
  readonly cardKey: string | null;
  readonly isFaceDown: boolean | null;
  readonly pieceKey: string | null;
  readonly dice: readonly number[] | null;
  readonly fieldKey: string | null;
  readonly value: string | null;
  readonly text: string | null;
  readonly result: GroupResult | null;
}

export interface MatchView {
  readonly matchId: string;
  readonly seq: number;
  readonly serverTime: string;
  readonly status: MatchStatus;
  readonly mySeatNumber: number;
  readonly currentSeatNumber: number | null;
  readonly round: number;
  readonly turnNumber: number;
  readonly players: readonly PlayerView[];
  readonly deckCount: number;
  readonly discardCount: number;
  readonly discardTop: CardInstance | null;
  readonly table: readonly TableCardView[];
  readonly pieces: readonly PieceInstance[];
  readonly dice: readonly number[];
  readonly timerEndsAt: string | null;
  readonly messages: readonly MatchMessage[];
  readonly winnerSeatNumber: number | null;
  readonly loserSeatNumber: number | null;
  readonly groupResult: GroupResult | null;
  readonly canUndo: boolean;
  readonly lastAction: ActionSummary | null;
  readonly recentActions: readonly ActionSummary[];
}

export interface ViewSource {
  readonly matchId: string;
  readonly seq: number;
  readonly status: MatchStatus;
  readonly state: MatchState;
  readonly events: readonly MatchEvent[];
  readonly game: GameDefinition;
  readonly canUndo: boolean;
  readonly now: Date;
}

const RECENT_ACTIONS = 20;

const canReadMessage = (
  message: {
    readonly seatNumber: number;
    readonly targetSeatNumber?: number | null;
  },
  seat: number,
): boolean =>
  (message.targetSeatNumber ?? null) === null ||
  message.targetSeatNumber === seat ||
  message.seatNumber === seat;

const isFieldPublic = (game: GameDefinition, fieldKey: string): boolean =>
  game.playerFields.some((field) => field.key === fieldKey && field.isPublic);

const cardOf = ({ cardId, cardKey }: CardInstance): CardInstance => ({
  cardId,
  cardKey,
});

function viewPlayer(
  player: MatchPlayer,
  game: GameDefinition,
  seat: number,
): PlayerView {
  const isMine = player.seatNumber === seat;
  return {
    seatNumber: player.seatNumber,
    name: player.name,
    exitOrder: player.exitOrder,
    handCount: player.hand.length,
    hand: isMine || game.isHandPublic ? player.hand.map(cardOf) : null,
    fieldValues: player.fieldValues.map(({ fieldKey, value }) => {
      const isHidden = !isMine && !isFieldPublic(game, fieldKey);
      return { fieldKey, isHidden, value: isHidden ? null : value };
    }),
  };
}

/** Quem pode saber qual foi a carta da jogada. */
function canSeeCard(
  { type, seatNumber, data }: MatchEvent,
  game: GameDefinition,
  seat: number,
): boolean {
  switch (type) {
    case 'draw':
    case 'back':
      return game.isHandPublic || seatNumber === seat;
    case 'give':
      return (
        game.isHandPublic ||
        seatNumber === seat ||
        data.targetSeatNumber === seat
      );
    case 'tpick':
      return !data.isFaceDown || game.isHandPublic || seatNumber === seat;
    case 'play':
    case 'tflip':
      // Carta virada na mesa é verso para todos, inclusive quem a jogou.
      return !data.isFaceDown;
    default:
      return true;
  }
}

function summarize(
  event: MatchEvent,
  game: GameDefinition,
  seat: number,
): ActionSummary {
  const { data } = event;
  const canSeeValue =
    !data.fieldKey ||
    isFieldPublic(game, data.fieldKey) ||
    (data.targetSeatNumber ?? event.seatNumber) === seat;
  return {
    seq: event.seq,
    turnNumber: event.turnNumber,
    seatNumber: event.seatNumber,
    type: event.type,
    targetSeatNumber: data.targetSeatNumber ?? null,
    count: data.count ?? null,
    cardKey: canSeeCard(event, game, seat) ? (data.cardKey ?? null) : null,
    isFaceDown: data.isFaceDown ?? null,
    pieceKey: data.pieceKey ?? null,
    dice: data.dice ?? null,
    fieldKey: data.fieldKey ?? null,
    value: canSeeValue ? (data.value ?? null) : null,
    text: data.text ?? null,
    result: data.result ?? null,
  };
}

/** A jogada desfeita e o próprio desfazer saem da lista. */
function visibleActions(
  { events, game }: ViewSource,
  seat: number,
): ActionSummary[] {
  const undone = new Set(events.map((event) => event.undoneSeq));
  return events
    .filter(
      (event) =>
        event.undoneSeq === null &&
        !undone.has(event.seq) &&
        (event.type !== 'msg' ||
          canReadMessage(
            { ...event.data, seatNumber: event.seatNumber },
            seat,
          )),
    )
    .slice(-RECENT_ACTIONS)
    .map((event) => summarize(event, game, seat));
}

/**
 * Única função que gera o que sai da partida (RT-006). Tudo é copiado campo a
 * campo: um campo novo no estado não vaza por esquecimento.
 */
export function viewFor(source: ViewSource, seat: number): MatchView {
  const { state, game } = source;
  const recentActions = visibleActions(source, seat);
  const discardTop = state.discard.at(-1);
  return {
    matchId: source.matchId,
    seq: source.seq,
    serverTime: source.now.toISOString(),
    status: source.status,
    mySeatNumber: seat,
    currentSeatNumber: state.currentSeatNumber,
    round: state.round,
    turnNumber: state.turnNumber,
    players: state.players.map((player) => viewPlayer(player, game, seat)),
    deckCount: state.deck.length,
    discardCount: state.discard.length,
    discardTop: discardTop ? cardOf(discardTop) : null,
    table: state.table.map((card) => ({
      cardId: card.cardId,
      cardKey: card.isFaceDown ? null : card.cardKey,
      seatNumber: card.seatNumber,
      isFaceDown: card.isFaceDown,
    })),
    pieces: state.pieces.map(({ pieceId, pieceKey, x, y, rotation }) => ({
      pieceId,
      pieceKey,
      x,
      y,
      rotation,
    })),
    dice: state.dice,
    timerEndsAt: state.timerEndsAt,
    messages: state.messages
      .filter((message) => canReadMessage(message, seat))
      .map(({ seatNumber, targetSeatNumber, text }) => ({
        seatNumber,
        targetSeatNumber,
        text,
      })),
    winnerSeatNumber: state.winnerSeatNumber,
    loserSeatNumber: state.loserSeatNumber,
    groupResult: state.groupResult,
    canUndo: source.canUndo,
    lastAction: recentActions.at(-1) ?? null,
    recentActions,
  };
}
