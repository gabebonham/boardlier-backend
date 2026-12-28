import { WindowCounter } from './window-counter.js';

describe('WindowCounter', () => {
  it('conta por chave e zera quando a janela acaba', () => {
    const counter = new WindowCounter(1000);
    expect([counter.add('a', 0), counter.add('a', 999)]).toEqual([1, 2]);
    expect(counter.add('b', 500)).toBe(1);
    expect(counter.count('a', 1000)).toBe(0);
    expect(counter.count('b', 1000)).toBe(1);
  });
});
