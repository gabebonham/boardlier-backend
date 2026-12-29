/** A Vercel define esta variável no build e na execução. */
export const isOnVercel = (): boolean => process.env.VERCEL === '1';
