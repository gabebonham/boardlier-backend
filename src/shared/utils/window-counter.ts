interface Window {
  count: number;
  readonly resetAt: number;
}

const MAX_KEYS = 10_000;

/** Conta ocorrências por chave em janelas de tempo fixas, na memória. */
export class WindowCounter {
  private readonly windows = new Map<string, Window>();

  add(key: string, windowMs: number, now: number = Date.now()): number {
    const current = this.windows.get(key);
    if (current && current.resetAt > now) {
      current.count += 1;
      return current.count;
    }
    this.windows.delete(key);
    this.makeRoom(now);
    this.windows.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }

  count(key: string, now: number = Date.now()): number {
    const current = this.windows.get(key);
    return current && current.resetAt > now ? current.count : 0;
  }

  /** Quem varia a chave não pode consumir a memória toda. */
  private makeRoom(now: number): void {
    if (this.windows.size < MAX_KEYS) return;
    for (const [key, { resetAt }] of this.windows) {
      if (resetAt <= now) this.windows.delete(key);
    }
    const [oldest] = this.windows.keys();
    if (this.windows.size >= MAX_KEYS) this.windows.delete(oldest);
  }
}
