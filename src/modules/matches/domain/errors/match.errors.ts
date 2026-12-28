import { DomainError } from '../../../../shared/domain/domain-error.js';

/** BR-012 */
export class MatchNotFoundError extends DomainError {
  readonly kind = 'not-found';
  readonly code = 'MatchNotFound';

  constructor() {
    super('Partida não encontrada.');
  }
}

/** BR-013 */
export class NotInMatchError extends DomainError {
  readonly kind = 'forbidden';
  readonly code = 'NotInMatch';

  constructor() {
    super('Você não tem assento nesta partida.');
  }
}

/** BR-014 */
export class MatchFinishedError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'MatchFinished';

  constructor() {
    super('A partida já terminou.');
  }
}

/** BR-015 */
export class PlayerOutError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'PlayerOut';

  constructor() {
    super('Quem saiu da partida só assiste e lê.');
  }
}

/** BR-016 */
export class NotYourTurnError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'NotYourTurn';

  constructor() {
    super('Não é a sua vez.');
  }
}

/** BR-017 */
export class InvalidTargetError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'InvalidTarget';

  constructor() {
    super('O alvo da ação não existe ou não está ao alcance.');
  }
}

/** BR-018 */
export class EmptyDeckError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'EmptyDeck';

  constructor() {
    super('O monte está vazio.');
  }
}

/** BR-019 */
export class PieceOutOfStockError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'PieceOutOfStock';

  constructor() {
    super('Todas as peças deste modelo já estão na mesa.');
  }
}

/** BR-020 */
export class InstrumentOffError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'InstrumentOff';

  constructor() {
    super('Este instrumento não está ligado no jogo.');
  }
}

/** BR-021 */
export class UndoNotAllowedError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'UndoNotAllowed';

  constructor() {
    super('Esta jogada não pode ser desfeita.');
  }
}

/** BR-022 */
export class FieldAccessDeniedError extends DomainError {
  readonly kind = 'forbidden';
  readonly code = 'FieldAccessDenied';

  constructor() {
    super('Dado privado só é mudado pelo dono.');
  }
}

/** BR-023 */
export class PassNotAllowedError extends DomainError {
  readonly kind = 'forbidden';
  readonly code = 'PassNotAllowed';

  constructor() {
    super('Só o anfitrião passa a vez de quem está desconectado.');
  }
}

/** BR-024 */
export class NotCooperativeError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'NotCooperative';

  constructor() {
    super('Só jogo cooperativo registra o resultado do grupo.');
  }
}

/** BR-025 */
export class PrivateOffError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'PrivateOff';

  constructor() {
    super('O jogo não permite mensagens privadas.');
  }
}

/** Código genérico do contrato: a ação veio sem um campo obrigatório ou com valor inválido. */
export class InvalidPayloadError extends DomainError {
  readonly kind = 'validation';
  readonly code = 'InvalidPayload';

  constructor() {
    super('Dados da ação inválidos.');
  }
}
