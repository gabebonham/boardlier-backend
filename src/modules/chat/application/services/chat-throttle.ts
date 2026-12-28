import { Injectable } from '@nestjs/common';
import { TooFastError } from '../../domain/errors/chat.errors.js';
import type { ChatReader } from '../../domain/repositories/chat-message.repository.js';

const MAX_MESSAGES = 5;
const WINDOW_MS = 5_000;

/** BR-027: até 5 mensagens a cada 5 segundos por jogador. */
@Injectable()
export class ChatThrottle {
  private readonly sentAt = new Map<string, number[]>();

  register({ matchId, seatNumber }: ChatReader, now: number): void {
    const key = `${matchId}:${seatNumber}`;
    const recent = (this.sentAt.get(key) ?? []).filter(
      (time) => now - time < WINDOW_MS,
    );
    if (recent.length >= MAX_MESSAGES) throw new TooFastError();
    this.sentAt.delete(key);
    this.sentAt.set(key, [...recent, now]);
    this.discardOld(now);
  }

  private discardOld(now: number): void {
    // O Map guarda a ordem de inserção: o primeiro é o que falou há mais tempo.
    for (const [key, times] of this.sentAt) {
      if (now - times[times.length - 1] < WINDOW_MS) return;
      this.sentAt.delete(key);
    }
  }
}
