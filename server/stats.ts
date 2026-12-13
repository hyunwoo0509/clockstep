import { createHash, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { requireUser } from './auth.js';
import { hashIp } from './ip.js';
import { redisRestCredentials } from './kv.js';
import { jsonResult, type ApiCall, type ApiResult } from './http.js';

const DAY_TTL_SECONDS = 60 * 60 * 24 * 90;

export type StatsKind = 'hosted' | 'byok' | 'cached';

let client: Redis | null = null;
let clientKey = '';

function redis(): Redis | null {
  const credentials = redisRestCredentials();
  if (!credentials) return null;
  const key = `${credentials.url}|${credentials.token}`;
  if (!client || clientKey !== key) {
    client = new Redis({ url: credentials.url, token: credentials.token });
    clientKey = key;
  }
  return client;
}

export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** "u:<clerk id>" when signed in, otherwise "ip:<hash>". Never stores a raw IP. */
export async function statsIdentity(call: ApiCall, userId?: string | null): Promise<string> {
  if (userId) return `u:${userId}`;
  if (/^bearer\s+\S/i.test(call.authorization ?? '')) {
    try {
      const user = await requireUser(call);
      if (user.ok) return `u:${user.userId}`;
    } catch {
      // fall through to the IP hash
    }
  }
  return `ip:${hashIp(call.ip)}`;
}

/** Best-effort counter update. Never throws and never needs Redis. */
export async function recordUsage(kind: StatsKind, identity: string, now: Date = new Date()): Promise<void> {
  try {
    const r = redis();
    if (!r) return;
    const day = utcDay(now);
    const dayKey = `stats:day:${day}`;
    const dayUsers = `stats:users:day:${day}`;
    const p = r.pipeline();
    p.set('stats:since', now.toISOString(), { nx: true });
    if (kind === 'cached') {
      p.incr('stats:total:cached');
      p.hincrby(dayKey, 'cached', 1);
    } else {
      p.incr('stats:total:generations');
      p.incr(`stats:total:${kind}`);
      p.hincrby(dayKey, 'generations', 1);
      p.hincrby(dayKey, kind, 1);
      p.pfadd(`stats:users:${kind}`, identity);
    }
    p.pfadd('stats:users', identity);
    p.pfadd(dayUsers, identity);
    p.expire(dayKey, DAY_TTL_SECONDS);
    p.expire(dayUsers, DAY_TTL_SECONDS);
    await p.exec();
  } catch {
    // tracking must never break a request
  }
}

function tokenMatches(header: string | null | undefined, expected: string): boolean {
  const match = /^bearer\s+(.+)$/i.exec(header ?? '');
  if (!match) return false;
  const a = createHash('sha256').update(match[1]!.trim()).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

async function scan(r: Redis, pattern: string): Promise<string[]> {
  const out: string[] = [];
  let cursor = '0';
  let guard = 0;
  do {
    const [next, keys] = await r.scan(cursor, { match: pattern, count: 500 });
    cursor = String(next);
    out.push(...keys);
    guard += 1;
  } while (cursor !== '0' && guard < 2000);
  return out;
}

async function mgetNumbers(r: Redis, keys: string[]): Promise<number[]> {
  const values: number[] = [];
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500);
    const rows = await r.mget<unknown[]>(...chunk);
    for (const row of rows) values.push(Number(row) || 0);
  }
  return values;
}

async function clerkUserCount(): Promise<number | null> {
  const secret = process.env.CLERK_SECRET_KEY?.trim();
  if (!secret) return null;
  try {
    const response = await fetch('https://api.clerk.com/v1/users/count', {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { total_count?: unknown };
    return typeof data.total_count === 'number' ? data.total_count : null;
  } catch {
    return null;
  }
}

function lastDays(count: number, now: Date): string[] {
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) days.push(utcDay(new Date(now.getTime() - i * 86_400_000)));
  return days;
}

const num = (value: unknown): number => Number(value) || 0;

async function safe<T>(fallback: T, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch {
    return fallback;
  }
}

export async function handleStats(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'GET') return jsonResult(405, { error: 'Use GET.' });
  const expected = process.env.STATS_TOKEN?.trim();
  if (!expected) return jsonResult(503, { error: 'Stats are not configured.' });
  if (!tokenMatches(call.authorization, expected)) return jsonResult(401, { error: 'Unauthorized.' });
  const r = redis();
  if (!r) return jsonResult(503, { error: 'Stats storage is not configured.' });

  const now = new Date();
  const days = lastDays(7, now);

  const [since, totals, users, signups] = await Promise.all([
    safe<string | null>(null, async () => (await r.get<string>('stats:since')) ?? null),
    safe<unknown[]>([], () =>
      r.mget('stats:total:generations', 'stats:total:hosted', 'stats:total:byok', 'stats:total:cached'),
    ),
    safe<number[]>([0, 0, 0], async () => [
      await r.pfcount('stats:users'),
      await r.pfcount('stats:users:hosted'),
      await r.pfcount('stats:users:byok'),
    ]),
    clerkUserCount(),
  ]);

  const last7Days = await safe(
    days.map((day) => ({ day, generations: 0, hosted: 0, byok: 0, cachedHits: 0, uniqueUsers: 0 })),
    async () =>
      Promise.all(
        days.map(async (day) => {
          const hash = (await r.hgetall<Record<string, unknown>>(`stats:day:${day}`)) ?? {};
          const uniqueUsers = await r.pfcount(`stats:users:day:${day}`);
          return {
            day,
            generations: num(hash.generations),
            hosted: num(hash.hosted),
            byok: num(hash.byok),
            cachedHits: num(hash.cached),
            uniqueUsers: num(uniqueUsers),
          };
        }),
      ),
  );

  const free = await safe({ users: 0, used: 0 }, async () => {
    const keys = await scan(r, 'plan:free:*');
    const values = await mgetNumbers(r, keys);
    return {
      users: new Set(keys.map((key) => key.slice('plan:free:'.length))).size,
      used: values.reduce((sum, value) => sum + value, 0),
    };
  });
  const proUsers = await safe(0, async () => {
    const keys = await scan(r, 'plan:pro:*');
    const ids = new Set<string>();
    for (const key of keys) {
      const rest = key.slice('plan:pro:'.length);
      const cut = rest.lastIndexOf(':');
      ids.add(cut > 0 ? rest.slice(0, cut) : rest);
    }
    return ids.size;
  });
  const billingUsers = await safe(0, async () => (await scan(r, 'billing:user:*')).length);
  const storedGenerations = await safe(0, async () => (await scan(r, 'gen:*')).length);
  const quotaIpsByDay: Record<string, number> = {};
  const globalQuotaByDay: Record<string, number> = {};
  for (const day of days) {
    quotaIpsByDay[day] = await safe(0, async () => {
      const keys = await scan(r, `quota:generation:*:${day}`);
      return new Set(keys.map((key) => key.slice('quota:generation:'.length, -(day.length + 1)))).size;
    });
    globalQuotaByDay[day] = await safe(0, async () => num(await r.get(`quota:global:${day}`)));
  }

  return jsonResult(200, {
    generatedAt: now.toISOString(),
    trackingSince: since,
    totals: {
      generations: num(totals[0]),
      hosted: num(totals[1]),
      byok: num(totals[2]),
      cachedHits: num(totals[3]),
    },
    uniqueUsers: { all: num(users[0]), hosted: num(users[1]), byok: num(users[2]) },
    signups,
    existing: {
      usersWithFreeCounter: free.users,
      usersWithProCounter: proUsers,
      freeGenerationsUsed: free.used,
      billingUsers,
      quotaIpsByDay,
      globalQuotaByDay,
      storedGenerations,
    },
    last7Days,
  });
}
