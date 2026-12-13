import { identifyProblem } from '../src/core/canonical.js';
import { MAX_PROBLEM_CHARS, MIN_PROBLEM_CHARS } from '../src/core/types.js';
import { MAX_APPROACH_TOKENS, MAX_OUTPUT_TOKENS, resolveHostedModel } from '../src/llm/hosted.js';
import { approachSystemPrompt, approachUserPrompt, GENERIC_APPROACH_NOTE, parseApproachSuggestions } from '../src/llm/suggest.js';
import { APPROACHES } from '../src/approaches.js';
import { getKv, requireHostedKv } from './kv.js';
import { authorizeGeneration, authorizeSuggestion, readPlan } from './plan.js';
import { requireUser } from './auth.js';
import { handleBillingConfig, handleCheckout, handlePortal, handleStripeSetup, handleStripeWebhook, handleSyncCheckout } from './billing.js';
import { completeOpenRouter, OpenRouterError } from './openrouter.js';
import { isApproachId, isProblemId, lookupGeneration, sanitizeGeneration, writeGeneration } from './generationStore.js';
import { handleStats, recordUsage, statsIdentity } from './stats.js';
import { jsonResult, promptField, type ApiCall, type ApiResult } from './http.js';

const APPROACH_TTL_SECONDS = 60 * 60 * 24 * 7;

let keyWarned = false;

function hostedKey(): string | null {
  const key = process.env.OPENROUTER_API_KEY;
  if (key && key.trim()) return key.trim();
  if (!keyWarned) {
    keyWarned = true;
    console.warn('OPENROUTER_API_KEY is missing. Hosted generation is disabled.');
  }
  return null;
}

export async function handleQuota(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'GET') return jsonResult(405, { error: 'Use GET.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error, signedIn: false });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  const snapshot = await readPlan(store.kv, user.userId);
  return jsonResult(200, { signedIn: true, ...snapshot });
}

export async function handleGenerations(call: ApiCall): Promise<ApiResult> {
  if (call.method === 'GET') {
    const problemId = call.url.searchParams.get('problemId')?.trim() ?? '';
    const approachId = call.url.searchParams.get('approachId')?.trim() || 'auto';
    if (!isProblemId(problemId)) return jsonResult(400, { error: 'problemId must look like lc:two-sum or text:<hash>.' });
    if (approachId !== 'auto' && approachId !== 'optimal' && approachId !== 'several' && !isApproachId(approachId)) {
      return jsonResult(400, { error: 'approachId is not valid.' });
    }
    const generation = await lookupGeneration(getKv(), problemId, approachId);
    if (generation) await recordUsage('cached', await statsIdentity(call));
    return jsonResult(200, { generation });
  }
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use GET or POST.' });
  let body: unknown;
  try {
    body = await call.json();
  } catch {
    return jsonResult(400, { error: 'Body must be JSON.' });
  }
  const sanitized = sanitizeGeneration(body);
  if (!sanitized.ok) return jsonResult(400, { error: sanitized.error });
  const result = await writeGeneration(getKv(), sanitized.generation);
  if (result === 'stored' && sanitized.generation.provider !== 'hosted') {
    await recordUsage('byok', await statsIdentity(call));
  }
  return jsonResult(200, { stored: result === 'stored', generation: sanitized.generation });
}

export async function handleGenerate(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  let body: unknown;
  try {
    body = await call.json();
  } catch {
    return jsonResult(400, { error: 'Body must be JSON.' });
  }
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  if (!record) return jsonResult(400, { error: 'Body must be a JSON object.' });

  const model = resolveHostedModel(record.model);
  if (!model.ok) return jsonResult(400, { error: model.error });
  const system = promptField(record.system, 'system');
  if (!system.ok) return jsonResult(400, { error: system.error });
  const prompt = promptField(record.user, 'user');
  if (!prompt.ok) return jsonResult(400, { error: prompt.error });

  const problemId = typeof record.problemId === 'string' ? record.problemId.trim() : '';
  const approachId = typeof record.approachId === 'string' ? record.approachId.trim() : '';
  const skipCache = record.skipCache === true;
  if (!skipCache && problemId && approachId && isProblemId(problemId)) {
    const cached = await lookupGeneration(store.kv, problemId, approachId);
    if (cached) {
      const snapshot = await readPlan(store.kv, user.userId);
      await recordUsage('cached', await statsIdentity(call, user.userId));
      return jsonResult(200, { cached: true, generation: cached, ...snapshot });
    }
  }

  const key = hostedKey();
  if (!key) return jsonResult(503, { error: 'Hosted generation is not configured.' });

  const requestId = typeof record.usageId === 'string' ? record.usageId.trim() : '';
  const allowed = await authorizeGeneration(store.kv, user.userId, requestId);
  if (!allowed.ok) {
    return jsonResult(allowed.status, {
      error: allowed.message,
      ...allowed.snapshot,
    });
  }

  try {
    const content = await completeOpenRouter({
      apiKey: key,
      model: model.model,
      system: system.text,
      user: prompt.text,
      maxTokens: MAX_OUTPUT_TOKENS,
    });
    await recordUsage('hosted', await statsIdentity(call, user.userId));
    return jsonResult(200, { content, ...allowed.snapshot, model: model.model });
  } catch (error) {
    const message = error instanceof OpenRouterError ? error.message : 'Hosted generation failed.';
    return jsonResult(502, { error: message, ...allowed.snapshot });
  }
}

function approachCacheKey(problemId: string): string {
  return `approaches:${problemId}`;
}

export async function handleApproaches(call: ApiCall): Promise<ApiResult> {
  if (call.method !== 'POST') return jsonResult(405, { error: 'Use POST.' });
  const user = await requireUser(call);
  if (!user.ok) return jsonResult(user.status, { error: user.error });
  const store = requireHostedKv();
  if (!store.ok) return jsonResult(503, { error: store.error });
  let body: unknown;
  try {
    body = await call.json();
  } catch {
    return jsonResult(400, { error: 'Body must be JSON.' });
  }
  const problemText = body && typeof body === 'object' ? (body as { problemText?: unknown }).problemText : '';
  if (typeof problemText !== 'string' || problemText.trim().length < MIN_PROBLEM_CHARS) {
    return jsonResult(400, { error: 'Type at least 3 characters.' });
  }
  if (problemText.length > MAX_PROBLEM_CHARS) return jsonResult(400, { error: 'Problem text is too long.' });

  const identity = identifyProblem(problemText);
  const kv = store.kv;
  for (const id of [identity.id, ...identity.aliases]) {
    const hit = await kv.get(approachCacheKey(id));
    if (!hit) continue;
    const parsed = parseApproachSuggestions(hit);
    if (parsed) return jsonResult(200, { approaches: parsed, source: 'cache' });
  }

  const key = hostedKey();
  if (!key) {
    return jsonResult(200, { approaches: APPROACHES, source: 'fallback', message: GENERIC_APPROACH_NOTE });
  }

  const quota = await authorizeSuggestion(kv, user.userId);
  if (!quota.ok) return jsonResult(quota.status, { error: quota.message });

  try {
    const content = await completeOpenRouter({
      apiKey: key,
      model: 'deepseek/deepseek-v4-flash',
      system: approachSystemPrompt(),
      user: approachUserPrompt(problemText),
      maxTokens: MAX_APPROACH_TOKENS,
    });
    const parsed = parseApproachSuggestions(content);
    if (!parsed) return jsonResult(200, { approaches: APPROACHES, source: 'fallback', message: GENERIC_APPROACH_NOTE });
    const payload = JSON.stringify({ approaches: parsed });
    for (const id of [identity.id, ...identity.aliases]) {
      await kv.set(approachCacheKey(id), payload, APPROACH_TTL_SECONDS);
    }
    return jsonResult(200, { approaches: parsed, source: 'model' });
  } catch (error) {
    if (error instanceof OpenRouterError) {
      return jsonResult(200, { approaches: APPROACHES, source: 'fallback', message: GENERIC_APPROACH_NOTE });
    }
    return jsonResult(200, { approaches: APPROACHES, source: 'fallback', message: GENERIC_APPROACH_NOTE });
  }
}

export async function dispatch(pathname: string, call: ApiCall): Promise<ApiResult | null> {
  if (pathname === '/api/generate') return handleGenerate(call);
  if (pathname === '/api/approaches') return handleApproaches(call);
  if (pathname === '/api/generations') return handleGenerations(call);
  if (pathname === '/api/quota') return handleQuota(call);
  if (pathname === '/api/billing/config') return handleBillingConfig(call);
  if (pathname === '/api/billing/checkout') return handleCheckout(call);
  if (pathname === '/api/billing/portal') return handlePortal(call);
  if (pathname === '/api/billing/sync') return handleSyncCheckout(call);
  if (pathname === '/api/stripe/setup') return handleStripeSetup(call);
  if (pathname === '/api/stripe/webhook') return handleStripeWebhook(call);
  if (pathname === '/api/stats') return handleStats(call);
  return null;
}
