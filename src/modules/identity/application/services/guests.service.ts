import { Inject, Injectable } from '@nestjs/common';
import { Guest } from '../../domain/entities/guest.js';
import { GuestNotFoundError } from '../../domain/errors/guest-not-found.error.js';
import { GUEST_REPOSITORY } from '../../domain/repositories/guest.repository.js';
import type { GuestRepository } from '../../domain/repositories/guest.repository.js';
import type {
  CreateGuestInput,
  GuestOutput,
  GuestSessionOutput,
} from '../dtos/guest.dto.js';
import { toGuestOutput } from '../mappers/guest.mapper.js';
import { TOKEN_ISSUER } from '../ports/token-issuer.js';
import type { TokenIssuer } from '../ports/token-issuer.js';

@Injectable()
export class GuestsService {
  constructor(
    @Inject(GUEST_REPOSITORY) private readonly guests: GuestRepository,
    @Inject(TOKEN_ISSUER) private readonly tokens: TokenIssuer,
  ) {}

  async createGuest(input: CreateGuestInput): Promise<GuestSessionOutput> {
    const guest = Guest.create(input.name, new Date());
    await this.guests.addGuest(guest);
    return {
      ...toGuestOutput(guest),
      accessToken: await this.tokens.issue(guest.id.value),
    };
  }

  /** API do módulo: usada por `matches` para dar nome ao assento (BR-001). */
  async getGuestById(id: string): Promise<GuestOutput> {
    const guest = await this.guests.findGuestById(id);
    if (!guest) throw new GuestNotFoundError();
    return toGuestOutput(guest);
  }
}
