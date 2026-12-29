import { WindowCounter } from './window-counter.js';

describe('WindowCounter', () => {
  it('conta por chave e zera quando a janela acaba', () => {
    const counter = new WindowCounter();
    expect([counter.add('a', 1000, 0), counter.add('a', 1000, 999)]).toEqual([
      1, 2,
    ]);
    expect(counter.add('b', 1000, 500)).toBe(1);
    expect(counter.count('a', 1000)).toBe(0);
    expect(counter.count('b', 1000)).toBe(1);
    expect(counter.add('a', 1000, 1000)).toBe(1);
  });
});
