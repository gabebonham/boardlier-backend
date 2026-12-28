import type { MatchView } from '../../domain/services/match-view.js';
import type {
  MatchPresenceOutput,
  PieceDragged,
  SeatRef,
} from '../dtos/match.dto.js';

export const MATCH_NOTIFIER = Symbol('MATCH_NOTIFIER');

export interface MatchNotifier {
  /** Prende a conexão ao assento. Devolve `false` se ela já caiu. */
  attach(connectionId: string, seat: SeatRef): boolean;
  /** Estado de partida só sai por aqui, e só como `MatchView`. */
  sendView(view: MatchView): void;
  sendDrag(matchId: string, drag: PieceDragged): void;
  sendPresence(matchId: string, presence: MatchPresenceOutput): void;
}
