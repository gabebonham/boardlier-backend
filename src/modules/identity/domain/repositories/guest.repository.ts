import type { Guest } from '../entities/guest.js';

export const GUEST_REPOSITORY = Symbol('GUEST_REPOSITORY');

export interface GuestRepository {
  findGuestById(id: string): Promise<Guest | null>;
  addGuest(guest: Guest): Promise<void>;
}
