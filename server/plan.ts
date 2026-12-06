import { DEFAULT_GLOBAL_DAILY_LIMIT, GLOBAL_LIMIT_MESSAGE } from '../src/llm/hosted.js';
import type { Kv } from './kv.js';

const WEEK_TTL_SECONDS = 60 * 60 * 24 * 14;
const DAY_TTL_SECONDS = 60 * 60 * 48;
const SEEN_TTL_SECONDS = 60 * 60 * 48;

export interface PlanSnapshot {
  plan: 'free' | 'pro';
  used: number;
  limit: number;
  remaining: number;
  /** Next Monday 00:00 UTC for Pro. Null on the free lifetime plan. */
  resetsAt: string | null;
}

export function positiveInt(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.floor(parsed);
}

export function freeLifetimeLimit(): number {
  return positiveInt(process.env.FREE_LIFETIME_LIMIT, 10);
}

export function proWeeklyLimit(): number {
  return positiveInt(process.env.PRO_WEEKLY_LIMIT, 100);
}

/** Backstop so one account cannot turn retries into unbounded model calls. */
export function userDailyLlmCap(): number {
  return positiveInt(process.env.USER_DAILY_LLM_CAP, 360);
}

export function globalDailyLimit(): number {
  return positiveInt(process.env.GLOBAL_DAILY_LIMIT, DEFAULT_GLOBAL_DAILY_LIMIT);
}

export function dayStamp(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Monday 00:00 UTC of the week that contains `now`. */
export function weekStart(now = new Date()): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date;
}

export function weekKey(now = new Date()): string {
  return weekStart(now).toISOString().slice(0, 10);
}

export function nextWeekStart(now = new Date()): Date {
  const next = weekStart(now);
  next.setUTCDate(next.getUTCDate() + 7);
  return next;
}

export interface SubscriptionRecord {
  userId: string;
  status: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  currentPeriodEnd: number | null;
}

export function isProStatus(status: string | undefined): boolean {
  return status === 'active' || status === 'trialing';
}

function userKey(userId: string): string {
  return `billing:user:${userId}`;
}

function customerKey(customerId: string): string {
  return `billing:customer:${customerId}`;
}

export async function readSubscription(kv: Kv, userId: string): Promise<SubscriptionRecord | null> {
  const raw = await kv.get(userKey(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SubscriptionRecord;
    if (!parsed || parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function userIdForCustomer(kv: Kv, customerId: string): Promise<string | null> {
  if (!customerId) return null;
  return kv.get(customerKey(customerId));
}

export async function saveSubscription(kv: Kv, record: SubscriptionRecord): Promise<void> {
  await kv.set(userKey(record.userId), JSON.stringify(record), 0);
  if (record.stripeCustomerId) await kv.set(customerKey(record.stripeCustomerId), record.userId, 0);
}

async function countOf(kv: Kv, key: string): Promise<number> {
  const value = Number((await kv.get(key)) ?? 0);
  return Number.isFinite(value) ? value : 0;
}

export async function readPlan(kv: Kv, userId: string, now = new Date()): Promise<PlanSnapshot> {
  const subscription = await readSubscription(kv, userId);
  const pro = isProStatus(subscription?.status);
  if (pro) {
    const limit = proWeeklyLimit();
    const used = await countOf(kv, `plan:pro:${userId}:${weekKey(now)}`);
    return { plan: 'pro', used, limit, remaining: Math.max(0, limit - used), resetsAt: nextWeekStart(now).toISOString() };
  }
  const limit = freeLifetimeLimit();
  const used = await countOf(kv, `plan:free:${userId}`);
  return { plan: 'free', used, limit, remaining: Math.max(0, limit - used), resetsAt: null };
}

function paywallMessage(snapshot: PlanSnapshot): string {
  if (snapshot.plan === 'pro') {
    return `You've used this week's ${snapshot.limit} Pro generations. The allowance resets Monday 00:00 UTC.`;
  }
  return `You've used your ${snapshot.limit} free generations. Pro is $9.99 a month for ${proWeeklyLimit()} generations a week.`;
}

export const SAFETY_LIMIT_MESSAGE = 'Daily safety limit reached for this account. Try again tomorrow.';

async function chargeCall(kv: Kv, userId: string, now: Date): Promise<{ ok: true } | { ok: false; status: 429; message: string }> {
  const rawKey = `plan:llm:${userId}:${dayStamp(now)}`;
  const globalKey = `quota:global:${dayStamp(now)}`;
  const rawNext = await kv.incr(rawKey, DAY_TTL_SECONDS);
  if (rawNext > userDailyLlmCap()) {
    await kv.decr(rawKey);
    return { ok: false, status: 429, message: SAFETY_LIMIT_MESSAGE };
  }
  const globalNext = await kv.incr(globalKey, DAY_TTL_SECONDS);
  if (globalNext > globalDailyLimit()) {
    await kv.decr(globalKey);
    await kv.decr(rawKey);
    return { ok: false, status: 429, message: GLOBAL_LIMIT_MESSAGE };
  }
  return { ok: true };
}

/**
 * One hosted generation, including later repair/retry calls that reuse `requestId`.
 * Raw model calls are capped separately.
 */
export async function authorizeGeneration(
  kv: Kv,
  userId: string,
  requestId: string,
  now = new Date(),
): Promise<{ ok: true; snapshot: PlanSnapshot } | { ok: false; status: 402 | 429; message: string; snapshot: PlanSnapshot }> {
  const current = await readPlan(kv, userId, now);
  const seenKey = requestId ? `plan:seen:${userId}:${requestId}` : '';
  const seen = seenKey ? await kv.get(seenKey) : null;
  if (!seen && current.remaining <= 0) {
    return { ok: false, status: 402, message: paywallMessage(current), snapshot: current };
  }
  const call = await chargeCall(kv, userId, now);
  if (!call.ok) return { ok: false, status: 429, message: call.message, snapshot: current };
  if (seen) return { ok: true, snapshot: current };

  const pro = current.plan === 'pro';
  const planKey = pro ? `plan:pro:${userId}:${weekKey(now)}` : `plan:free:${userId}`;
  const ttl = pro ? WEEK_TTL_SECONDS : 0;
  const next = await kv.incr(planKey, ttl);
  if (seenKey) await kv.set(seenKey, '1', SEEN_TTL_SECONDS);
  if (next > current.limit) {
    await kv.decr(planKey);
    if (seenKey) await kv.decr(seenKey);
    const blocked = { ...current, used: current.limit, remaining: 0 };
    return { ok: false, status: 402, message: paywallMessage(blocked), snapshot: blocked };
  }
  return {
    ok: true,
    snapshot: { ...current, used: next, remaining: Math.max(0, current.limit - next) },
  };
}

/** Approach suggestions spend model calls but not a generation. */
export async function authorizeSuggestion(
  kv: Kv,
  userId: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; status: 429; message: string }> {
  return chargeCall(kv, userId, now);
}
