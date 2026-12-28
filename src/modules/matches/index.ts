export type { MatchChatContext } from './application/dtos/match.dto.js';
export { MatchesService } from './application/services/matches.service.js';
export {
  InvalidTargetError,
  MatchFinishedError,
  MatchNotFoundError,
  NotInMatchError,
  PlayerOutError,
  PrivateOffError,
} from './domain/errors/match.errors.js';
export {
  PlayerJoinedMatchEvent,
  RoomExpiredEvent,
} from './domain/events/match.events.js';
export { MatchesModule } from './matches.module.js';
