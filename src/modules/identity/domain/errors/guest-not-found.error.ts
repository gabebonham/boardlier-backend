import { DomainError } from '../../../../shared/domain/domain-error.js';

/** BR-001 */
export class GuestNotFoundError extends DomainError {
  readonly kind = 'not-found';
  readonly code = 'GuestNotFound';

  constructor() {
    super('Convidado não encontrado.');
  }
}
