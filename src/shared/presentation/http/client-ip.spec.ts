import { getClientIp } from './client-ip.js';

const request = (ip: string, forwarded?: string) => ({
  ip,
  headers: { 'x-vercel-forwarded-for': forwarded },
});

describe('getClientIp', () => {
  it('só confia no cabeçalho dentro da Vercel', () => {
    expect(getClientIp(request('10.0.0.1', '1.2.3.4'), true)).toBe('1.2.3.4');
    expect(getClientIp(request('10.0.0.1', '1.2.3.4'), false)).toBe('10.0.0.1');
  });

  it('agrupa IPv6 por /64 e reconhece IPv4 mapeado', () => {
    const a = getClientIp(request('2001:db8::1'), false);
    expect(getClientIp(request('2001:db8:0:0:9:9:9:9'), false)).toBe(a);
    expect(getClientIp(request('::ffff:1.2.3.4'), false)).toBe('1.2.3.4');
  });
});
