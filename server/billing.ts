import Stripe from 'stripe';
import type { Kv } from './kv.js';
import { readSubscription, saveSubscription, userIdForCustomer, type SubscriptionRecord } from './plan.js';
import { jsonResult, type ApiCall, type ApiResult } from './http.js';
import { requireUser } from './auth.js';
import { requireHostedKv } from './kv.js';

export const PRICE_LOOKUP_KEY = 'clockstep_pro_monthly';

export interface StripeEventLike {
  type: string;
  data: { object: Record<string, unknown> };
}

function stringId(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'id' in value && typeof (value as { id: unknown }).id === 'string') {
    return (value as { id: string }).id;
  }
  return '';
}

function clerkUserId(object: Record<string, unknown>): string {
  const metadata = object.metadata;
  if (metadata && typeof metadata === 'object' && 'clerkUserId' in metadata) {
    const id = (metadata as { clerkUserId?: unknown }).clerkUserId;
    if (typeof id === 'string' && id.trim()) return id.trim();
  }
  return typeof object.client_reference_id === 'string' ? object.client_reference_id : '';
}

export async function applyStripeEvent(kv: Kv, event: StripeEventLike): Promise<void> {
  const object = event.data.object;
  if (event.type === 'checkout.session.completed') {
    const userId = clerkUserId(object);
    const stripeCustomerId = stringId(object.customer);
    const stripeSubscriptionId = stringId(object.subscription);
    if (!userId || !stripeCustomerId) return;
    const payment = typeof object.payment_status === 'string' ? object.payment_status : 'paid';
    const previous = await readSubscription(kv, userId);
    await saveSubscription(kv, {
      userId,
      status: payment === 'unpaid' ? 'incomplete' : 'active',
      stripeCustomerId,
      stripeSubscriptionId: stripeSubscriptionId || previous?.stripeSubscriptionId || '',
      currentPeriodEnd: previous?.currentPeriodEnd ?? null,
    });
    return;
  }

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const stripeCustomerId = stringId(object.customer);
    const userId = clerkUserId(object) || (await userIdForCustomer(kv, stripeCustomerId)) || '';
    if (!userId) return;
    const status = event.type === 'customer.subscription.deleted' ? 'canceled' : String(object.status ?? 'canceled');
    const periodEnd = typeof object.current_period_end === 'number' ? object.current_period_end : null;
    const previous = await readSubscription(kv, userId);
    await saveSubscription(kv, {
      userId,
      status,
      stripeCustomerId: stripeCustomerId || previous?.stripeCustomerId || '',
      stripeSubscriptionId: stringId(object.id) || previous?.stripeSubscriptionId || '',
      currentPeriodEnd: periodEnd,
    });
    return;
  }

  if (event.type === 'invoice.payment_failed') {
    const stripeCustomerId = stringId(object.customer);
    const userId = (await userIdForCustomer(kv, stripeCustomerId)) || '';
    if (!userId) return;
    const previous = await readSubscription(kv, userId);
    const record: SubscriptionRecord = {
      userId,
      status: 'past_due',
      stripeCustomerId: stripeCustomerId || previous?.stripeCustomerId || '',
      stripeSubscriptionId: stringId(object.subscription) || previous?.stripeSubscriptionId || '',
      currentPeriodEnd: previous?.currentPeriodEnd ?? null,
    };
    await saveSubscription(kv, record);
  }
}

export function verifyStripePayload(raw: string, signature: string, secret: string): StripeEventLike {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY?.trim() || 'sk_test_placeholder');
  const event = stripe.webhooks.constructEvent(raw, signature, secret);
  return { type: event.type, data: { object: event.data.object as unknown as Record<string, unknown> } };
}

export function appUrl(): string {
  const configured = (process.env.APP_URL ?? '').trim().replace(/\/$/, '');
  if (configured) return configured;
  if (process.env.VERCEL_ENV === 'production') return 'https://clockstep.vercel.app';
  return '';
}

/** Checkout redirect does not need a publishable key. Either name is accepted if a client reads it. */
export function stripePublishableKey(): string {
  return (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim();
}

export function billingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_PRICE_ID?.trim() && appUrl());
}

function stripeOrError(): { ok: true; stripe: Stripe; priceId: string; appUrl: string } | { ok: false; error: string } {
  if (!billingConfigured()) return { ok: false, error: 'Billing is not configured.' };
  return {
    ok: true,
    stripe: new Stripe(process.env.STRIPE_SECRET_KEY!.trim()),
    priceId: process.env.STRIPE_PRICE_ID!.trim(),
    appUrl: appUrl(),
  };
}

export async function handleCheckout(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  if (!billingConfigured()) return jsonResult(200, { comingSoon: true });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const billing = stripeOrError();
  if (!billing.ok) return jsonResult(503, { error: billing.error });
  const existing = await readSubscription(store.kv, user.userId);
  const session = await billing.stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: billing.priceId, quantity: 1 }],
    success_url: `${billing.appUrl}/account?checkout=success`,
    cancel_url: `${billing.appUrl}/pricing?checkout=cancel`,
    client_reference_id: user.userId,
    metadata: { clerkUserId: user.userId },
    subscription_data: { metadata: { clerkUserId: user.userId } },
    ...(existing?.stripeCustomerId ? { customer: existing.stripeCustomerId } : {}),
    allow_promotion_codes: true,
  });
  if (!session.url) return jsonResult(502, { error: 'Stripe did not return a checkout URL.' });
  return jsonResult(200, { url: session.url });
}

export async function handlePortal(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const billing = stripeOrError();
  if (!billing.ok) return jsonResult(503, { error: billing.error });
  const existing = await readSubscription(store.kv, user.userId);
  if (!existing?.stripeCustomerId) return jsonResult(400, { error: 'Subscribe before managing billing.' });
  const session = await billing.stripe.billingPortal.sessions.create({
    customer: existing.stripeCustomerId,
    return_url: `${billing.appUrl}/account`,
  });
  return jsonResult(200, { url: session.url });
}

export async function handleBillingConfig(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'GET') return jsonResult(405, { error: 'Use GET.' });
  return jsonResult(200, { enabled: billingConfigured() });
}

export async function handleStripeWebhook(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return jsonResult(503, { error: 'Stripe webhook is not configured.' });
  const signature = call.stripeSignature?.trim() ?? '';
  if (!signature) return jsonResult(400, { error: 'Missing Stripe signature.' });
  let event: StripeEventLike;
  try {
    event = verifyStripePayload(call.rawBody ?? '', signature, secret);
  } catch {
    return jsonResult(400, { error: 'Invalid Stripe signature.' });
  }
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  await applyStripeEvent(store.kv, event);
  return jsonResult(200, { received: true });
}
