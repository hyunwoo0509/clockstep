import { DEFAULT_GLOBAL_DAILY_LIMIT, SUGGEST_DAILY_LIMIT, VISITOR_DAILY_LIMIT, VISITOR_LIMIT_MESSAGE, GLOBAL_LIMIT_MESSAGE } from '../src/llm/hosted.js';
import type { Kv } from './kv.js';

export type QuotaBucket = 'generation' | 'suggest';

const VISITOR_LIMITS: Record<QuotaBucket, number> = {
  generation: VISITOR_DAILY_LIMIT,
  suggest: SUGGEST_DAILY_LIMIT,
};

const QUOTA_TTL_SECONDS = 60 * 60 * 48;

export function globalDailyLimit(): number {
  const raw = process.env.GLOBAL_DAILY_LIMIT;
  if (raw == null || raw.trim() === '') return DEFAULT_GLOBAL_DAILY_LIMIT;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_GLOBAL_DAILY_LIMIT;
  return Math.floor(parsed);
}

export function dayStamp(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export interface QuotaOk {
  ok: true;
  remaining: number;
  limit: number;
}

export interface QuotaDenied {
  ok: false;
  status: 429;
  message: string;
  remaining: number;
  limit: number;
}

export async function consumeQuota(kv: Kv, ipHash: string, bucket: QuotaBucket, now = new Date()): Promise<QuotaOk | QuotaDenied> {
  const day = dayStamp(now);
  const limit = VISITOR_LIMITS[bucket];
  const visitorKey = `quota:${bucket}:${ipHash}:${day}`;
  const globalKey = `quota:global:${day}`;
  const visitorNext = await kv.incr(visitorKey, QUOTA_TTL_SECONDS);
  if (visitorNext > limit) {
    await kv.decr(visitorKey);
    return { ok: false, status: 429, message: VISITOR_LIMIT_MESSAGE, remaining: 0, limit };
  }
  const cap = globalDailyLimit();
  const globalNext = await kv.incr(globalKey, QUOTA_TTL_SECONDS);
  if (globalNext > cap) {
    await kv.decr(globalKey);
    await kv.decr(visitorKey);
    return { ok: false, status: 429, message: GLOBAL_LIMIT_MESSAGE, remaining: Math.max(0, limit - (visitorNext - 1)), limit };
  }
  return { ok: true, remaining: limit - visitorNext, limit };
}

export async function peekGenerationQuota(kv: Kv, ipHash: string, now = new Date()) {
  const day = dayStamp(now);
  const limit = VISITOR_DAILY_LIMIT;
  const used = Number((await kv.get(`quota:generation:${ipHash}:${day}`)) ?? 0);
  const globalUsed = Number((await kv.get(`quota:global:${day}`)) ?? 0);
  const cap = globalDailyLimit();
  return {
    limit,
    used: Number.isFinite(used) ? used : 0,
    remaining: Math.max(0, limit - (Number.isFinite(used) ? used : 0)),
    globalLimit: cap,
    globalRemaining: Math.max(0, cap - (Number.isFinite(globalUsed) ? globalUsed : 0)),
  };
}
