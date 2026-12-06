import Stripe from 'stripe';
import type { Kv } from './kv.js';
import { readSubscription, saveSubscription, userIdForCustomer, type SubscriptionRecord } from './plan.js';
import { jsonResult, type ApiCall, type ApiResult } from './http.js';
import { requireUser } from './auth.js';
import { requireHostedKv } from './kv.js';

export const PRICE_LOOKUP_KEY = 'clockstep_pro_monthly';
export const PRICE_CACHE_KEY = 'stripe:price:clockstep_pro_monthly';
export const WEBHOOK_SECRET_KEY = 'stripe:webhook:secret';
export const WEBHOOK_ENDPOINT_KEY = 'stripe:webhook:endpoint';
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_failed',
] as const;

export interface StripeBillingClient {
  prices: {
    list: (params: { lookup_keys?: string[]; limit?: number }) => Promise<{ data: Array<{ id: string }> }>;
    create: (
      params: {
        product: string;
        unit_amount: number;
        currency: string;
        recurring: { interval: 'month' };
        lookup_key: string;
      },
      options?: { idempotencyKey?: string },
    ) => Promise<{ id: string }>;
  };
  products: {
    create: (params: { name: string }, options?: { idempotencyKey?: string }) => Promise<{ id: string }>;
  };
  webhookEndpoints: {
    list: (params?: { limit?: number }) => Promise<{ data: Array<{ id: string; url: string | null }> }>;
    create: (params: { url: string; enabled_events: string[] }) => Promise<{ id: string; secret?: string | null }>;
    del: (id: string) => Promise<unknown>;
  };
  checkout: {
    sessions: {
      create: (params: Record<string, unknown>) => Promise<{ url: string | null }>;
      retrieve: (id: string, params?: { expand?: string[] }) => Promise<Record<string, unknown>>;
    };
  };
  billingPortal: {
    sessions: {
      create: (params: { customer: string; return_url: string }) => Promise<{ url: string }>;
    };
  };
}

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

function defaultStripeClient(key: string): StripeBillingClient {
  return new Stripe(key) as unknown as StripeBillingClient;
}

let clientFactory: (key: string) => StripeBillingClient = defaultStripeClient;

export function setStripeClientForTests(factory: ((key: string) => StripeBillingClient) | null) {
  clientFactory = factory ?? defaultStripeClient;
}

function stripeClient(): StripeBillingClient {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error('Stripe is not configured.');
  return clientFactory(key);
}

export async function ensurePrice(stripe: StripeBillingClient, kv: Kv): Promise<string> {
  const fromEnv = process.env.STRIPE_PRICE_ID?.trim();
  if (fromEnv) return fromEnv;
  const cached = (await kv.get(PRICE_CACHE_KEY))?.trim();
  if (cached) return cached;
  const listed = await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], limit: 1 });
  const found = listed.data[0]?.id;
  if (found) {
    await kv.set(PRICE_CACHE_KEY, found, 0);
    return found;
  }
  const product = await stripe.products.create({ name: 'Clockstep Pro' }, { idempotencyKey: 'clockstep-pro-product' });
  let created: { id: string };
  try {
    created = await stripe.prices.create(
      {
        product: product.id,
        unit_amount: 999,
        currency: 'usd',
        recurring: { interval: 'month' },
        lookup_key: PRICE_LOOKUP_KEY,
      },
      { idempotencyKey: PRICE_LOOKUP_KEY },
    );
  } catch {
    const again = await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], limit: 1 });
    if (!again.data[0]?.id) throw new Error('Could not create the Pro price.');
    created = again.data[0];
  }
  await kv.set(PRICE_CACHE_KEY, created.id, 0);
  return created.id;
}

export function webhookUrl(): string {
  return `${appUrl()}/api/stripe/webhook`;
}

export async function ensureWebhook(stripe: StripeBillingClient, kv: Kv): Promise<boolean> {
  if (process.env.STRIPE_WEBHOOK_SECRET?.trim()) return true;
  const url = webhookUrl();
  if (!appUrl()) return false;
  const stored = (await kv.get(WEBHOOK_SECRET_KEY))?.trim();
  const listed = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = listed.data.find((endpoint) => endpoint.url === url);
  if (existing && stored) {
    await kv.set(WEBHOOK_ENDPOINT_KEY, existing.id, 0);
    return true;
  }
  if (existing && !stored) await stripe.webhookEndpoints.del(existing.id);
  const created = await stripe.webhookEndpoints.create({ url, enabled_events: [...WEBHOOK_EVENTS] });
  if (!created.secret) return false;
  await kv.set(WEBHOOK_SECRET_KEY, created.secret, 0);
  await kv.set(WEBHOOK_ENDPOINT_KEY, created.id, 0);
  return true;
}

export async function webhookSigningSecret(kv: Kv): Promise<string> {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || (await kv.get(WEBHOOK_SECRET_KEY))?.trim() || '';
}

export async function syncFromCheckoutSession(kv: Kv, userId: string, session: Record<string, unknown>): Promise<void> {
  const owner = clerkUserId(session);
  if (owner && owner !== userId) throw new Error('This checkout belongs to another account.');
  const stripeCustomerId = stringId(session.customer);
  if (!stripeCustomerId) throw new Error('Checkout has no customer.');
  const subscription = session.subscription;
  const previous = await readSubscription(kv, userId);
  let status = 'active';
  let stripeSubscriptionId = '';
  let currentPeriodEnd: number | null = previous?.currentPeriodEnd ?? null;
  if (subscription && typeof subscription === 'object') {
    const record = subscription as Record<string, unknown>;
    stripeSubscriptionId = stringId(record.id ?? subscription);
    status = String(record.status ?? 'active');
    if (typeof record.current_period_end === 'number') currentPeriodEnd = record.current_period_end;
  } else {
    stripeSubscriptionId = stringId(subscription);
    const payment = typeof session.payment_status === 'string' ? session.payment_status : 'paid';
    status = payment === 'unpaid' ? 'incomplete' : 'active';
  }
  await saveSubscription(kv, {
    userId,
    status,
    stripeCustomerId,
    stripeSubscriptionId: stripeSubscriptionId || previous?.stripeSubscriptionId || '',
    currentPeriodEnd,
  });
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
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

function stripeOrError(): { ok: true; stripe: Stripe; appUrl: string } | { ok: false; error: string } {
  if (!billingConfigured()) return { ok: false, error: 'Billing is not configured.' };
  const url = appUrl();
  if (!url) return { ok: false, error: 'APP_URL is not configured.' };
  return { ok: true, stripe: new Stripe(process.env.STRIPE_SECRET_KEY!.trim()), appUrl: url };
}

export async function handleCheckout(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  if (!billingConfigured()) return jsonResult(200, { comingSoon: true });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const stripe = stripeClient();
  const url = appUrl();
  if (!url) return jsonResult(503, { error: 'APP_URL is not configured.' });
  const priceId = await ensurePrice(stripe, store.kv);
  try {
    await ensureWebhook(stripe, store.kv);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : 'Could not ensure the Stripe webhook.');
  }
  const existing = await readSubscription(store.kv, user.userId);
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${url}/account?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url}/pricing?checkout=cancel`,
    client_reference_id: user.userId,
    metadata: { clerkUserId: user.userId },
    subscription_data: { metadata: { clerkUserId: user.userId } },
    ...(existing?.stripeCustomerId ? { customer: existing.stripeCustomerId } : {}),
    allow_promotion_codes: true,
  } as Record<string, unknown>);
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

export async function handleSyncCheckout(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  if (!billingConfigured()) return jsonResult(200, { comingSoon: true });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  let body: unknown = {};
  try {
    body = await call.json();
  } catch {
    body = {};
  }
  const sessionId = body && typeof body === 'object' ? (body as { sessionId?: unknown }).sessionId : '';
  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) return jsonResult(400, { error: 'Missing checkout session.' });
  const session = await stripeClient().checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
  const owner = clerkUserId(session);
  if (owner && owner !== user.userId) return jsonResult(403, { error: 'This checkout belongs to another account.' });
  await syncFromCheckoutSession(store.kv, user.userId, session);
  return jsonResult(200, { ok: true });
}

export async function handleStripeSetup(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'GET') return jsonResult(405, { error: 'Use GET.' });
  if (!billingConfigured()) return jsonResult(200, { ok: false, priceReady: false, webhookReady: false });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const stripe = stripeClient();
  let priceReady = false;
  let webhookReady = false;
  try {
    await ensurePrice(stripe, store.kv);
    priceReady = true;
  } catch (error) {
    console.warn(error instanceof Error ? error.message : 'Could not ensure the Pro price.');
  }
  try {
    webhookReady = await ensureWebhook(stripe, store.kv);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : 'Could not ensure the Stripe webhook.');
  }
  return jsonResult(200, { ok: priceReady, priceReady, webhookReady });
}

export async function handleBillingConfig(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'GET') return jsonResult(405, { error: 'Use GET.' });
  return jsonResult(200, { enabled: billingConfigured() });
}

export async function handleStripeWebhook(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const secret = await webhookSigningSecret(store.kv);
  if (!secret) return jsonResult(503, { error: 'Stripe webhook is not configured.' });
  const signature = call.stripeSignature?.trim() ?? '';
  if (!signature) return jsonResult(400, { error: 'Missing Stripe signature.' });
  let event: StripeEventLike;
  try {
    event = verifyStripePayload(call.rawBody ?? '', signature, secret);
  } catch {
    return jsonResult(400, { error: 'Invalid Stripe signature.' });
  }
  await applyStripeEvent(store.kv, event);
  return jsonResult(200, { received: true });
}
