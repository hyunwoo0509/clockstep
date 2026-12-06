import type { CachedGeneration } from '../cache/types.js';

/** Models the hosted proxy will call. Anything else is rejected. */
export const HOSTED_MODELS = ['deepseek/deepseek-v4-flash', 'openai/gpt-5-mini'] as const;

export type HostedModel = (typeof HOSTED_MODELS)[number];

export const DEFAULT_HOSTED_MODEL: HostedModel = 'deepseek/deepseek-v4-flash';

export const VISITOR_DAILY_LIMIT = 10;

export const SUGGEST_DAILY_LIMIT = 20;

export const DEFAULT_GLOBAL_DAILY_LIMIT = 300;

/** Cap on completion tokens for a reel. The client cannot raise this. */
export const MAX_OUTPUT_TOKENS = 4096;

/** Cap for the cheap approach-suggestion call. */
export const MAX_APPROACH_TOKENS = 500;

export const VISITOR_LIMIT_MESSAGE = 'Daily free limit reached, try tomorrow or add your own key';

export const GLOBAL_LIMIT_MESSAGE = 'The free pool is used up for today. Try tomorrow or add your own key.';

export const HOSTED_MODEL_ERROR = 'Hosted mode only allows deepseek/deepseek-v4-flash and openai/gpt-5-mini.';

export class PaywallError extends Error {
  readonly paywall = true;
  constructor(message: string) {
    super(message);
    this.name = 'PaywallError';
  }
}

export class SignInRequiredError extends Error {
  readonly signIn = true;
  constructor(message: string) {
    super(message);
    this.name = 'SignInRequiredError';
  }
}

export function isHostedModel(model: string): model is HostedModel {
  return (HOSTED_MODELS as readonly string[]).includes(model);
}

/** Empty means the server default. A non-empty unknown id is an error. */
export function hostedModelError(model: string): string | null {
  const trimmed = model.trim();
  if (!trimmed || isHostedModel(trimmed)) return null;
  return HOSTED_MODEL_ERROR;
}

export function resolveHostedModel(input: unknown): { ok: true; model: HostedModel } | { ok: false; error: string } {
  if (input == null || (typeof input === 'string' && !input.trim())) {
    return { ok: true, model: DEFAULT_HOSTED_MODEL };
  }
  if (typeof input !== 'string') return { ok: false, error: HOSTED_MODEL_ERROR };
  const model = input.trim();
  if (!isHostedModel(model)) return { ok: false, error: HOSTED_MODEL_ERROR };
  return { ok: true, model };
}

/** Thrown by the hosted provider when the server already has a verified trace. */
export class HostedCacheHit extends Error {
  readonly generation: CachedGeneration;

  constructor(generation: CachedGeneration) {
    super('Shared cache hit');
    this.name = 'HostedCacheHit';
    this.generation = generation;
  }
}
