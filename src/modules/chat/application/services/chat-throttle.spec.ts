import { TooFastError } from '../../domain/errors/chat.errors.js';
import { ChatThrottle } from './chat-throttle.js';

describe('ChatThrottle', () => {
  it('BR-027: até 5 mensagens a cada 5 segundos, por jogador', () => {
    const throttle = new ChatThrottle();
    const ana = { matchId: 'm', seatNumber: 1 };
    for (let i = 0; i < 5; i += 1) throttle.register(ana, i * 100);
    expect(() => throttle.register(ana, 4_999)).toThrow(TooFastError);
    expect(() =>
      throttle.register({ ...ana, seatNumber: 2 }, 500),
    ).not.toThrow();
    expect(() => throttle.register(ana, 5_000)).not.toThrow();
  });
});
