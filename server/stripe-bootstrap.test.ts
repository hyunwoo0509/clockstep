import { afterEach, describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { setSessionVerifierForTests } from './auth.js';
import {
  PRICE_CACHE_KEY,
  PRICE_LOOKUP_KEY,
  WEBHOOK_EVENTS,
  WEBHOOK_SECRET_KEY,
  ensurePrice,
  ensureWebhook,
  handleCheckout,
  handleStripeSetup,
  handleStripeWebhook,
  handleSyncCheckout,
  setStripeClientForTests,
  type StripeBillingClient,
} from './billing.js';
import { createMemoryKv, getKv, resetKvForTests } from './kv.js';
import { readPlan } from './plan.js';
import type { ApiCall } from './http.js';

function call(method: string, path: string, body?: unknown): ApiCall {
  return {
    method,
    url: new URL(path, 'https://clockstep.vercel.app'),
    ip: '203.0.113.9',
    authorization: 'Bearer test',
    json: async () => body ?? {},
    rawBody: body ? JSON.stringify(body) : '',
  };
}

afterEach(() => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PRICE_ID;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.APP_URL;
  delete process.env.VERCEL_ENV;
  setSessionVerifierForTests(null);
  setStripeClientForTests(null);
  resetKvForTests();
});

describe('Stripe bootstrap', () => {
  it('creates the monthly price once, caches it, and treats a secret key as configured', async () => {
    const kv = createMemoryKv();
    const created: unknown[] = [];
    const stripe = {
      prices: {
        list: async () => ({ data: [] as { id: string }[] }),
        create: async (params: { lookup_key: string; unit_amount: number; currency: string }, options?: { idempotencyKey?: string }) => {
          created.push({ params, options });
          return { id: 'price_new' };
        },
      },
      products: {
        create: async (params: { name: string }) => {
          expect(params.name).toBe('Clockstep Pro');
          return { id: 'prod_1' };
        },
      },
    } as unknown as StripeBillingClient;
    expect(await ensurePrice(stripe, kv)).toBe('price_new');
    expect(created[0]).toMatchObject({
      params: { lookup_key: PRICE_LOOKUP_KEY, unit_amount: 999, currency: 'usd' },
      options: { idempotencyKey: PRICE_LOOKUP_KEY },
    });
    expect(await kv.get(PRICE_CACHE_KEY)).toBe('price_new');
    expect(await ensurePrice(stripe, kv)).toBe('price_new');
    expect(created).toHaveLength(1);
  });

  it('reuses an existing lookup_key price', async () => {
    const kv = createMemoryKv();
    let created = 0;
    const stripe = {
      prices: {
        list: async (params: { lookup_keys?: string[] }) => {
          expect(params.lookup_keys).toEqual([PRICE_LOOKUP_KEY]);
          return { data: [{ id: 'price_existing' }] };
        },
        create: async () => {
          created += 1;
          return { id: 'nope' };
        },
      },
      products: { create: async () => ({ id: 'prod' }) },
    } as unknown as StripeBillingClient;
    expect(await ensurePrice(stripe, kv)).toBe('price_existing');
    expect(created).toBe(0);
  });

  it('stores a webhook secret on create and recreates when the endpoint exists without one', async () => {
    process.env.APP_URL = 'https://clockstep.vercel.app';
    const kv = createMemoryKv();
    const deleted: string[] = [];
    let endpoints = [{ id: 'we_old', url: 'https://clockstep.vercel.app/api/stripe/webhook' }];
    const stripe = {
      webhookEndpoints: {
        list: async () => ({ data: endpoints }),
        del: async (id: string) => {
          deleted.push(id);
          endpoints = [];
        },
        create: async (params: { url: string; enabled_events: string[] }) => {
          expect(params.url).toBe('https://clockstep.vercel.app/api/stripe/webhook');
          expect(params.enabled_events).toEqual([...WEBHOOK_EVENTS]);
          endpoints = [{ id: 'we_new', url: params.url }];
          return { id: 'we_new', secret: 'whsec_created' };
        },
      },
    } as unknown as StripeBillingClient;
    expect(await ensureWebhook(stripe, kv)).toBe(true);
    expect(deleted).toEqual(['we_old']);
    expect(await kv.get(WEBHOOK_SECRET_KEY)).toBe('whsec_created');
    expect(await ensureWebhook(stripe, kv)).toBe(true);
    expect(deleted).toEqual(['we_old']);
  });

  it('setup and checkout expose no secrets, and the return path activates Pro', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_bootstrap';
    process.env.APP_URL = 'https://clockstep.vercel.app';
    setSessionVerifierForTests(async () => 'user_1');
    const calls: string[] = [];
    const stripe = {
      prices: {
        list: async () => ({ data: [{ id: 'price_1' }] }),
        create: async () => ({ id: 'price_1' }),
      },
      products: { create: async () => ({ id: 'prod_1' }) },
      webhookEndpoints: {
        list: async () => ({ data: [] }),
        del: async () => undefined,
        create: async () => {
          calls.push('webhook');
          return { id: 'we_1', secret: 'whsec_hidden' };
        },
      },
      checkout: {
        sessions: {
          create: async (params: { line_items: { price: string }[]; success_url: string }) => {
            calls.push('checkout');
            expect(params.line_items[0]?.price).toBe('price_1');
            expect(params.success_url).toContain('session_id={CHECKOUT_SESSION_ID}');
            return { url: 'https://checkout.stripe.test/pay' };
          },
          retrieve: async (id: string) => {
            expect(id).toBe('cs_test_1');
            return {
              id,
              customer: 'cus_1',
              client_reference_id: 'user_1',
              metadata: { clerkUserId: 'user_1' },
              subscription: { id: 'sub_1', status: 'active', current_period_end: 1_900_000_000 },
            };
          },
        },
      },
      billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.test' }) } },
    } as unknown as StripeBillingClient;
    setStripeClientForTests(() => stripe);
    const setup = await handleStripeSetup(call('GET', '/api/stripe/setup'));
    expect(setup.status).toBe(200);
    expect(setup.body).toEqual({ ok: true, priceReady: true, webhookReady: true });
    expect(JSON.stringify(setup.body)).not.toContain('whsec_hidden');
    const checkout = await handleCheckout(call('POST', '/api/billing/checkout'));
    expect(checkout).toMatchObject({ status: 200, body: { url: 'https://checkout.stripe.test/pay' } });
    expect(calls).toEqual(['webhook', 'webhook', 'checkout']);
    const synced = await handleSyncCheckout(call('POST', '/api/billing/sync', { sessionId: 'cs_test_1' }));
    expect(synced).toEqual({ status: 200, body: { ok: true } });
    expect(await readPlan(getKv(), 'user_1')).toMatchObject({ plan: 'pro', limit: 100 });
  });

  it('verifies the webhook with the secret stored in Redis', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_bootstrap';
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { metadata: { clerkUserId: 'user_9' }, customer: 'cus_9', subscription: 'sub_9', payment_status: 'paid' } },
    });
    const header = new Stripe('sk_test_placeholder').webhooks.generateTestHeaderString({ payload, secret: 'whsec_redis' });
    await getKv().set('stripe:webhook:secret', 'whsec_redis', 0);
    const result = await handleStripeWebhook({
      method: 'POST',
      url: new URL('https://clockstep.vercel.app/api/stripe/webhook'),
      ip: '203.0.113.9',
      rawBody: payload,
      stripeSignature: header,
      json: async () => JSON.parse(payload),
    });
    expect(result.status).toBe(200);
    expect(await readPlan(getKv(), 'user_9')).toMatchObject({ plan: 'pro' });
  });
});
