import { DomainError } from '../../../../shared/domain/domain-error.js';

/** BR-026 */
export class ChatOffError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'ChatOff';

  constructor() {
    super('Este jogo não tem chat auxiliar.');
  }
}

/** BR-027 */
export class TooFastError extends DomainError {
  readonly kind = 'rule';
  readonly code = 'TooFast';

  constructor() {
    super('Muitas mensagens seguidas. Espere alguns segundos.');
  }
}
