import { TrimmedField } from '../../../../../shared/presentation/http/fields.js';

export class CreateGuestRequest {
  @TrimmedField({ min: 1, max: 20 })
  readonly name: string;
}
