import { randomInt, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Randomness } from '../../domain/services/randomness.js';

@Injectable()
export class CryptoRandomness implements Randomness {
  int(max: number): number {
    return randomInt(max);
  }

  id(): string {
    return randomUUID();
  }
}
