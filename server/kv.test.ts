import { afterEach, describe, expect, it } from 'vitest';
import { redisRestCredentials, requireHostedKv, resetKvForTests } from './kv.js';

afterEach(() => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.VERCEL;
  resetKvForTests();
});

describe('redis env names', () => {
  it('reads Marketplace KV_REST_API credentials and prefers the Upstash names', () => {
    process.env.KV_REST_API_URL = 'https://market.upstash.io';
    process.env.KV_REST_API_TOKEN = 'market-token';
    expect(redisRestCredentials()).toEqual({ url: 'https://market.upstash.io', token: 'market-token' });
    process.env.VERCEL = '1';
    expect(requireHostedKv().ok).toBe(true);
    resetKvForTests();
    process.env.UPSTASH_REDIS_REST_URL = 'https://preferred.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'preferred-token';
    expect(redisRestCredentials()).toEqual({ url: 'https://preferred.upstash.io', token: 'preferred-token' });
  });
});
