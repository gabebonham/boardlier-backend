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
  /** Só para as conexões desta instância: cada uma monta as próprias visões. */
  sendView(view: MatchView): void;
  /** `isShared`: há jogadores em outras instâncias. */
  sendDrag(matchId: string, drag: PieceDragged, isShared: boolean): void;
  sendPresence(matchId: string, presence: MatchPresenceOutput): void;
}
