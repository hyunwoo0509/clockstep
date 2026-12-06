import { afterEach, describe, expect, it, vi } from 'vitest';
import { GLOBAL_LIMIT_MESSAGE, VISITOR_DAILY_LIMIT, VISITOR_LIMIT_MESSAGE } from '../src/llm/hosted.js';
import { hashIp } from './ip.js';
import { createMemoryKv, kvString, MEMORY_KV_WARNING, resetKvForTests, getKv } from './kv.js';
import { consumeQuota, peekGenerationQuota } from './limits.js';

afterEach(() => {
  delete process.env.GLOBAL_DAILY_LIMIT;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  resetKvForTests();
  vi.restoreAllMocks();
});

describe('visitor limits', () => {
  it('hashes the IP and stops at 10 generations with the daily message', async () => {
    const kv = createMemoryKv();
    const seen: string[] = [];
    const ip = '203.0.113.8';
    const hashed = hashIp(ip);
    const wrapped = {
      get: (key: string) => kv.get(key),
      set: (key: string, value: string, ttl: number) => {
        seen.push(key);
        return kv.set(key, value, ttl);
      },
      incr: (key: string, ttl: number) => {
        seen.push(key);
        return kv.incr(key, ttl);
      },
      decr: (key: string) => kv.decr(key),
    };
    for (let i = 0; i < VISITOR_DAILY_LIMIT; i++) {
      const result = await consumeQuota(wrapped, hashed, 'generation');
      expect(result.ok).toBe(true);
    }
    const blocked = await consumeQuota(wrapped, hashed, 'generation');
    expect(blocked).toMatchObject({ ok: false, status: 429, message: VISITOR_LIMIT_MESSAGE, remaining: 0 });
    expect(seen.join(' ')).not.toContain(ip);
    expect(seen.some((key) => key.includes(hashed))).toBe(true);
    const quota = await peekGenerationQuota(kv, hashed);
    expect(quota.remaining).toBe(0);
    expect(quota.limit).toBe(10);
  });

  it('enforces the global cap and rolls back the visitor count', async () => {
    process.env.GLOBAL_DAILY_LIMIT = '1';
    const kv = createMemoryKv();
    const first = await consumeQuota(kv, hashIp('203.0.113.1'), 'suggest');
    expect(first.ok).toBe(true);
    const second = await consumeQuota(kv, hashIp('203.0.113.2'), 'generation');
    expect(second).toMatchObject({ ok: false, message: GLOBAL_LIMIT_MESSAGE });
    const quota = await peekGenerationQuota(kv, hashIp('203.0.113.2'));
    expect(quota.remaining).toBe(10);
    expect(quota.globalRemaining).toBe(0);
  });

  it('warns and uses memory when Upstash is not configured', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    getKv();
    getKv();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toBe(MEMORY_KV_WARNING);
  });

  it('stringifies Upstash values that were auto-parsed', () => {
    expect(kvString({ approaches: [{ id: 'bfs' }] })).toBe('{"approaches":[{"id":"bfs"}]}');
    expect(kvString(3)).toBe('3');
    expect(kvString(null)).toBeNull();
  });
});
