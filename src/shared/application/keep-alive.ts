import { waitUntil } from '@vercel/functions';

/** Na Vercel, a função pode ser congelada depois da resposta. Isto a segura. */
export function keepAlive(work: Promise<unknown>): void {
  waitUntil(work.catch(() => undefined));
}
