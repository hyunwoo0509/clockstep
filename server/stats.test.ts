import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleStats } from './stats.js';
import type { ApiCall } from './http.js';

function call(authorization?: string, method = 'GET'): ApiCall {
  return { method, url: new URL('https://x.test/api/stats'), ip: '1.2.3.4', authorization, json: async () => ({}) };
}

describe('stats auth', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.STATS_TOKEN;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('503 when STATS_TOKEN is unset', async () => {
    expect((await handleStats(call('Bearer x'))).status).toBe(503);
  });
  it('401 without or with a wrong token', async () => {
    process.env.STATS_TOKEN = 'secret';
    expect((await handleStats(call())).status).toBe(401);
    expect((await handleStats(call('Bearer nope'))).status).toBe(401);
    expect((await handleStats(call('secret'))).status).toBe(401);
  });
  it('405 for non-GET', async () => {
    process.env.STATS_TOKEN = 'secret';
    expect((await handleStats(call('Bearer secret', 'POST'))).status).toBe(405);
  });
  it('passes auth with the right token (503 only because Redis is absent)', async () => {
    process.env.STATS_TOKEN = 'secret';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.KV_REST_API_URL;
    const result = await handleStats(call('Bearer secret'));
    expect(result.status).toBe(503);
    expect((result.body as { error: string }).error).toMatch(/storage/);
  });
});
