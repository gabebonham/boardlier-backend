import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { TokenIssuer } from '../../application/ports/token-issuer.js';

@Injectable()
export class JwtTokenIssuer implements TokenIssuer {
  constructor(private readonly jwt: JwtService) {}

  issue(guestId: string): Promise<string> {
    return this.jwt.signAsync({ sub: guestId, roles: ['player'] });
  }
}
