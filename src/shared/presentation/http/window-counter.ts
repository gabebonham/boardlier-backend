interface Window {
  count: number;
  readonly resetAt: number;
}

/** Conta ocorrências por chave em janelas de tempo fixas. Fica em memória. */
export class WindowCounter {
  private readonly windows = new Map<string, Window>();

  constructor(private readonly windowMs: number) {}

  add(key: string, now: number = Date.now()): number {
    this.discardExpired(now);
    const current = this.windows.get(key);
    if (current) {
      current.count += 1;
      return current.count;
    }
    this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
    return 1;
  }

  count(key: string, now: number = Date.now()): number {
    this.discardExpired(now);
    return this.windows.get(key)?.count ?? 0;
  }

  private discardExpired(now: number): void {
    // O Map guarda a ordem de inserção: o primeiro é sempre o mais antigo.
    for (const [key, { resetAt }] of this.windows) {
      if (resetAt > now) return;
      this.windows.delete(key);
    }
  }
}
