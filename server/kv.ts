import { Redis } from '@upstash/redis';

export interface Kv {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incr(key: string, ttlSeconds: number): Promise<number>;
  decr(key: string): Promise<void>;
}

export const MEMORY_KV_WARNING =
  'Redis REST URL or token is missing (UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN). Using in-memory limits and cache. These reset when the server instance stops.';

/** Marketplace Upstash uses KV_REST_API_*; the app names stay as fallbacks. */
export function redisRestCredentials(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url, token };
}

/** Upstash auto-parses JSON. Counters come back as numbers. Keep both as strings for the store. */
export function kvString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return JSON.stringify(value);
}

interface MemoryEntry {
  value: string;
  expires: number;
}

export function createMemoryKv(now: () => number = Date.now): Kv {
  const rows = new Map<string, MemoryEntry>();
  const live = (key: string) => {
    const row = rows.get(key);
    if (!row) return null;
    if (row.expires <= now()) {
      rows.delete(key);
      return null;
    }
    return row;
  };
  return {
    async get(key) {
      return live(key)?.value ?? null;
    },
    async set(key, value, ttlSeconds) {
      const expires = ttlSeconds > 0 ? now() + ttlSeconds * 1000 : Number.POSITIVE_INFINITY;
      rows.set(key, { value, expires });
    },
    async incr(key, ttlSeconds) {
      const row = live(key);
      const next = (row ? Number(row.value) : 0) + 1;
      const expires = ttlSeconds > 0 ? (row?.expires ?? now() + ttlSeconds * 1000) : Number.POSITIVE_INFINITY;
      rows.set(key, { value: String(next), expires });
      return next;
    },
    async decr(key) {
      const row = live(key);
      if (!row) return;
      const next = Number(row.value) - 1;
      if (next <= 0) rows.delete(key);
      else rows.set(key, { value: String(next), expires: row.expires });
    },
  };
}

export function createUpstashKv(url: string, token: string): Kv {
  const redis = new Redis({ url, token });
  return {
    async get(key) {
      return kvString(await redis.get(key));
    },
    async set(key, value, ttlSeconds) {
      if (ttlSeconds > 0) await redis.set(key, value, { ex: ttlSeconds });
      else await redis.set(key, value);
    },
    async incr(key, ttlSeconds) {
      const next = await redis.incr(key);
      if (next === 1 && ttlSeconds > 0) await redis.expire(key, ttlSeconds);
      return next;
    },
    async decr(key) {
      await redis.decr(key);
    },
  };
}

let singleton: Kv | null = null;
let warned = false;

export function getKv(): Kv {
  if (singleton) return singleton;
  const credentials = redisRestCredentials();
  if (credentials) {
    singleton = createUpstashKv(credentials.url, credentials.token);
    return singleton;
  }
  if (!warned) {
    warned = true;
    console.warn(MEMORY_KV_WARNING);
  }
  singleton = createMemoryKv();
  return singleton;
}

export const HOSTED_STORE_ERROR = 'Hosted storage is not configured.';

/** Production on Vercel must have Upstash. Local dev and tests may use memory. */
export function requireHostedKv(): { ok: true; kv: Kv } | { ok: false; error: string } {
  if (redisRestCredentials()) return { ok: true, kv: getKv() };
  if (process.env.VERCEL) return { ok: false, error: HOSTED_STORE_ERROR };
  return { ok: true, kv: getKv() };
}

export function resetKvForTests() {
  singleton = null;
  warned = false;
}
