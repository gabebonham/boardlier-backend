import { KeyedQueue } from './keyed-queue.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('KeyedQueue', () => {
  it('mantém a ordem na mesma chave, mesmo depois de uma falha', async () => {
    const queue = new KeyedQueue();
    const log: number[] = [];
    const slow = queue.run('a', async () => {
      await wait(20);
      log.push(1);
    });
    const broken = queue.run('a', () => Promise.reject(new Error('x')));
    const last = queue.run('a', () => Promise.resolve(log.push(2)));
    await expect(broken).rejects.toThrow('x');
    await Promise.all([slow, last]);
    expect(log).toEqual([1, 2]);
  });

  it('não bloqueia outra chave', async () => {
    const queue = new KeyedQueue();
    const log: string[] = [];
    const slow = queue.run('a', async () => {
      await wait(20);
      log.push('a');
    });
    await queue.run('b', () => Promise.resolve(log.push('b')));
    await slow;
    expect(log).toEqual(['b', 'a']);
  });
});
