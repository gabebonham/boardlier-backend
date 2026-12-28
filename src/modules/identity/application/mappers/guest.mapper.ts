import type { Guest } from '../../domain/entities/guest.js';
import type { GuestOutput } from '../dtos/guest.dto.js';

export const toGuestOutput = (guest: Guest): GuestOutput => ({
  id: guest.id.value,
  name: guest.name,
});
