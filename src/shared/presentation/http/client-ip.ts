import { isIPv6 } from 'node:net';
import type { Request } from 'express';
import { isOnVercel } from '../../utils/is-on-vercel.js';

/** Escrito pela Vercel por cima do que o cliente mandar. Fora dela, é forjável. */
const VERCEL_IP = 'x-vercel-forwarded-for';

export function getClientIp(
  request: Pick<Request, 'headers' | 'ip'>,
  isBehindVercel: boolean = isOnVercel(),
): string {
  const header = isBehindVercel ? request.headers[VERCEL_IP] : undefined;
  const ip =
    (typeof header === 'string' && header.split(',')[0].trim()) ||
    request.ip ||
    'desconhecido';
  return groupIp(ip);
}

/** Em IPv6, uma pessoa recebe um bloco /64 inteiro. */
function groupIp(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head, tail] = ip.toLowerCase().split('%')[0].split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  return `${[...start, ...Array<string>(zeros).fill('0'), ...end]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':')}::/64`;
}
