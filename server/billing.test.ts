import { describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { applyStripeEvent, verifyStripePayload } from './billing.js';
import { createMemoryKv } from './kv.js';
import { readPlan, readSubscription } from './plan.js';

describe('Stripe webhooks', () => {
  it('activates Pro from checkout and removes it when payment fails or the subscription ends', async () => {
    const kv = createMemoryKv();
    await applyStripeEvent(kv, {
      type: 'checkout.session.completed',
      data: {
        object: {
          client_reference_id: 'user_1',
          customer: 'cus_1',
          subscription: 'sub_1',
          metadata: { clerkUserId: 'user_1' },
        },
      },
    });
    expect(await readSubscription(kv, 'user_1')).toMatchObject({ status: 'active', stripeCustomerId: 'cus_1' });
    expect(await readPlan(kv, 'user_1')).toMatchObject({ plan: 'pro', limit: 100 });

    await applyStripeEvent(kv, {
      type: 'invoice.payment_failed',
      data: { object: { customer: 'cus_1', subscription: 'sub_1' } },
    });
    expect(await readPlan(kv, 'user_1')).toMatchObject({ plan: 'free' });

    await applyStripeEvent(kv, {
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_1',
          customer: 'cus_1',
          status: 'active',
          current_period_end: 1_800_000_000,
          metadata: { clerkUserId: 'user_1' },
        },
      },
    });
    expect(await readPlan(kv, 'user_1')).toMatchObject({ plan: 'pro' });

    await applyStripeEvent(kv, {
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { clerkUserId: 'user_1' } } },
    });
    expect((await readSubscription(kv, 'user_1'))?.status).toBe('canceled');
    expect(await readPlan(kv, 'user_1')).toMatchObject({ plan: 'free' });
  });

  it('rejects a webhook signature that does not match the secret', () => {
    const stripe = new Stripe('sk_test_placeholder');
    const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'checkout.session.completed', data: { object: {} } });
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_right' });
    expect(() => verifyStripePayload(payload, header, 'whsec_wrong')).toThrow();
    expect(verifyStripePayload(payload, header, 'whsec_right').type).toBe('checkout.session.completed');
  });
});
