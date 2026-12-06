import { createHash } from 'node:crypto';

/** Hash the visitor address so limits are not stored against a raw IP. */
export function hashIp(ip: string): string {
  return createHash('sha256').update(`clockstep|${ip}`).digest('hex').slice(0, 32);
}

export function ipFromHeaders(headers: { get(name: string): string | null }, fallback = 'unknown'): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  return fallback || 'unknown';
}
