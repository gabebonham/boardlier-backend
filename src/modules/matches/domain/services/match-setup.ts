import type { GameDefinition } from '../entities/game-definition.js';
import type { CardInstance, MatchState } from '../entities/match-state.js';
import type { Seat } from '../entities/room.js';
import { shuffle, type Randomness } from './randomness.js';

function dealtDeck(game: GameDefinition, random: Randomness): CardInstance[] {
  if (!game.hasCards) return [];
  const keys = game.cards.flatMap(({ key, quantity }) =>
    Array.from({ length: quantity }, () => key),
  );
  return shuffle(keys, random).map((cardKey) => ({
    cardId: random.id(),
    cardKey,
  }));
}

export function setupMatch(
  game: GameDefinition,
  seats: readonly Seat[],
  isFirstPlayerRandom: boolean,
  random: Randomness,
): MatchState {
  const deck = dealtDeck(game, random);
  const hands = seats.map((): CardInstance[] => []);
  for (let round = 0; round < game.initialHandSize; round += 1) {
    for (const hand of hands) hand.push(...deck.splice(0, 1));
  }
  const first = isFirstPlayerRandom ? random.int(seats.length) : 0;

  return {
    players: seats.map(({ number, name }, index) => ({
      seatNumber: number,
      name,
      hand: hands[index],
      fieldValues: game.playerFields.map(({ key, initialValue }) => ({
        fieldKey: key,
        value: initialValue,
      })),
      exitOrder: null,
    })),
    currentSeatNumber: game.hasTurns ? seats[first].number : null,
    round: 1,
    turnNumber: 1,
    deck,
    discard: [],
    table: [],
    pieces: game.hasPieces
      ? game.startingPieces.map((piece) => ({ ...piece, pieceId: random.id() }))
      : [],
    dice: [],
    timerEndsAt: null,
    messages: [],
    winnerSeatNumber: null,
    loserSeatNumber: null,
    groupResult: null,
  };
}
