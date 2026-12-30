import { DomainError } from '../../../../shared/domain/domain-error.js';

/** BR-002 */
export class RoomNotFoundError extends DomainError {
  readonly kind = 'not-found';
  readonly code = 'RoomNotFound';

  constructor() {
    super('Sala não encontrada.');
  }
}

/** BR-003 */
export class RoomFullError extends DomainError {
  readonly kind = 'conflict';
  readonly code = 'RoomFull';

  constructor() {
    super('A sala está cheia.');
  }
}

/** BR-004 */
export class RoomAlreadyStartedError extends DomainError {
  readonly kind = 'conflict';
  readonly code = 'RoomAlreadyStarted';

  constructor() {
    super('A partida desta sala já começou.');
  }
}

/** BR-005 */
export class HostOnlyError extends DomainError {
  readonly kind = 'forbidden';
  readonly code = 'HostOnly';

  constructor() {
    super('Só o anfitrião pode fazer isso.');
  }
}

/** BR-006 */
export class NotEnoughPlayersError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'NotEnoughPlayers';

  constructor() {
    super('Ainda faltam jogadores para começar.');
  }
}

/** BR-007 */
export class SeatNotFoundError extends DomainError {
  readonly kind = 'not-found';
  readonly code = 'SeatNotFound';

  constructor() {
    super('Assento não encontrado.');
  }
}

/** BR-008 */
export class HostCannotBeRemovedError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'HostCannotBeRemoved';

  constructor() {
    super('O anfitrião não pode remover a si mesmo.');
  }
}

/** BR-009 */
export class InvalidPlayerRangeError extends DomainError {
  readonly kind = 'validation';
  readonly code = 'InvalidPlayerRange';

  constructor() {
    super('O mínimo de jogadores não pode ser maior que o máximo.');
  }
}

/** BR-010 */
export class TooManyCardsError extends DomainError {
  readonly kind = 'validation';
  readonly code = 'TooManyCards';

  constructor() {
    super('Um jogo tem no máximo 500 cartas diferentes.');
  }
}

/** BR-011 */
export class InvalidGameDefinitionError extends DomainError {
  readonly kind = 'validation';
  readonly code = 'InvalidGameDefinition';
}

/** BR-028 */
export class ImageNotFoundError extends DomainError {
  readonly kind = 'not-found';
  readonly code = 'ImageNotFound';

  constructor() {
    super('Imagem não encontrada.');
  }
}

/** BR-029 */
export class InvalidImageError extends DomainError {
  readonly kind = 'validation';
  readonly code = 'InvalidImage';

  constructor() {
    super('Envie uma imagem PNG, JPEG ou WebP de até 2 MB.');
  }
}

/** BR-030 */
export class ImagesTooLargeError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'ImagesTooLarge';

  constructor() {
    super('As imagens de uma sala somam no máximo 20 MB.');
  }
}

/** BR-031 */
export class ImagesMissingError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'ImagesMissing';

  constructor() {
    super('Ainda faltam imagens do jogo para começar.');
  }
}
