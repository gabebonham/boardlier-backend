import { RateLimiter } from './rate-limiter.js';

describe('RateLimiter', () => {
  it('aceita a rajada, recusa o excesso e recupera com o tempo', () => {
    const limiter = new RateLimiter(15, 15, 0);
    const accepted = Array.from({ length: 30 }, () => limiter.take(0));
    expect(accepted.filter(Boolean)).toHaveLength(15);
    expect(limiter.take(1000)).toBe(true);
  });
});
