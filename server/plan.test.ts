import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKv } from './kv.js';
import {
  authorizeGeneration,
  authorizeSuggestion,
  nextWeekStart,
  readPlan,
  saveSubscription,
  weekKey,
} from './plan.js';

afterEach(() => {
  delete process.env.FREE_LIFETIME_LIMIT;
  delete process.env.PRO_WEEKLY_LIMIT;
  delete process.env.USER_DAILY_LLM_CAP;
  delete process.env.GLOBAL_DAILY_LIMIT;
});

const wednesday = new Date('2026-12-09T15:00:00.000Z');
const nextMonday = new Date('2026-12-14T00:00:00.000Z');

describe('plan quota', () => {
  it('uses Monday 00:00 UTC as the week boundary', () => {
    expect(weekKey(wednesday)).toBe('2026-12-07');
    expect(weekKey(new Date('2026-12-13T23:00:00.000Z'))).toBe('2026-12-07');
    expect(weekKey(nextMonday)).toBe('2026-12-14');
    expect(nextWeekStart(wednesday).toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });

  it('gives a free account 10 lifetime generations and stops', async () => {
    const kv = createMemoryKv();
    for (let i = 0; i < 10; i++) {
      const result = await authorizeGeneration(kv, 'user_free', `req-${i}`, wednesday);
      expect(result.ok).toBe(true);
    }
    const blocked = await authorizeGeneration(kv, 'user_free', 'req-11', wednesday);
    expect(blocked).toMatchObject({ ok: false, status: 402, snapshot: { plan: 'free', remaining: 0, limit: 10 } });
  });

  it('counts a repeated request id only once', async () => {
    const kv = createMemoryKv();
    await authorizeGeneration(kv, 'user_free', 'same', wednesday);
    await authorizeGeneration(kv, 'user_free', 'same', wednesday);
    const plan = await readPlan(kv, 'user_free', wednesday);
    expect(plan.used).toBe(1);
    expect(plan.remaining).toBe(9);
  });

  it('gives Pro a weekly allowance that resets on Monday', async () => {
    process.env.PRO_WEEKLY_LIMIT = '2';
    const kv = createMemoryKv();
    await saveSubscription(kv, {
      userId: 'user_pro',
      status: 'active',
      stripeCustomerId: 'cus_1',
      stripeSubscriptionId: 'sub_1',
      currentPeriodEnd: null,
    });
    expect((await authorizeGeneration(kv, 'user_pro', 'a', wednesday)).ok).toBe(true);
    expect((await authorizeGeneration(kv, 'user_pro', 'b', wednesday)).ok).toBe(true);
    const blocked = await authorizeGeneration(kv, 'user_pro', 'c', wednesday);
    expect(blocked).toMatchObject({ ok: false, status: 402, snapshot: { plan: 'pro', remaining: 0, limit: 2 } });
    const reset = await authorizeGeneration(kv, 'user_pro', 'd', nextMonday);
    expect(reset.ok).toBe(true);
    expect(await readPlan(kv, 'user_pro', nextMonday)).toMatchObject({ plan: 'pro', used: 1, remaining: 1 });
  });

  it('does not spend a free generation on a suggestion, and still caps raw calls', async () => {
    process.env.USER_DAILY_LLM_CAP = '1';
    const kv = createMemoryKv();
    expect((await authorizeSuggestion(kv, 'user_free', wednesday)).ok).toBe(true);
    const blocked = await authorizeSuggestion(kv, 'user_free', wednesday);
    expect(blocked.ok).toBe(false);
    expect(await readPlan(kv, 'user_free', wednesday)).toMatchObject({ used: 0, remaining: 10 });
  });
});
