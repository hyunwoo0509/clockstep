import { authHeaders } from '../auth/token.js';
import { APPROACHES, type ApproachOption } from '../approaches.js';
import { getProvider } from './providers.js';
import { VISITOR_LIMIT_MESSAGE } from './hosted.js';
import type { ProviderId } from '../settings.js';

const RESERVED = new Set(['auto', 'several', 'optimal']);

export const GENERIC_APPROACH_NOTE = "Couldn't tailor approaches, so these are general options.";

export const NEED_KEY_APPROACH_NOTE = 'Add a key in Settings, or use Free (hosted), for approaches that match this problem.';

export function approachSystemPrompt(): string {
  return [
    'You choose 2 to 4 algorithm approaches that genuinely fit the coding problem in the user message.',
    'Reply with one JSON object and no markdown:',
    '{"approaches":[{"id":"kebab-case","label":"Short name","blurb":"One sentence on how this solves this problem."}]}',
    'Every approach must be a real way to solve THIS problem.',
    'Do not suggest a technique that does not apply. A tree or graph problem is not two pointers or a sliding window. A linked list is not a DP table unless the problem actually needs one.',
    'ids are lowercase kebab-case. labels are at most 40 characters. blurbs are one sentence.',
    'Prefer approaches that can be shown step by step.',
  ].join('\n');
}

export function approachUserPrompt(problem: string): string {
  return `Problem:\n${problem.trim()}`;
}

function slug(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (id.length < 2 || id.length > 32) return null;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return null;
  return id;
}

function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
}

/** Parse a model reply into 2–4 approaches. Null means the caller should use the generic list. */
export function parseApproachSuggestions(raw: string): ApproachOption[] | null {
  const trimmed = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let body: unknown;
  try {
    body = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = (body as { approaches?: unknown }).approaches;
  if (!Array.isArray(list)) return null;
  const out: ApproachOption[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { id?: unknown; label?: unknown; blurb?: unknown };
    const id = slug(record.id);
    const label = clip(record.label, 40);
    const blurb = clip(record.blurb, 160);
    if (!id || RESERVED.has(id) || seen.has(id)) continue;
    if (label.length < 2 || blurb.length < 8) continue;
    seen.add(id);
    out.push({ id, label, blurb });
    if (out.length === 4) break;
  }
  return out.length >= 2 ? out : null;
}

export interface SuggestionResult {
  approaches: ApproachOption[];
  /** True when the generic chip list is showing. */
  fallback: boolean;
  message: string;
}

function generic(message: string): SuggestionResult {
  return { approaches: APPROACHES, fallback: true, message };
}

export async function requestApproaches(args: {
  problemText: string;
  providerId: ProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
  signal?: AbortSignal;
}): Promise<SuggestionResult> {
  if (args.providerId === 'hosted') {
    try {
      const response = await fetch('/api/approaches', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ problemText: args.problemText }),
        signal: args.signal,
      });
      const data = (await response.json().catch(() => null)) as { error?: string; approaches?: ApproachOption[]; source?: string; message?: string } | null;
      if (response.status === 401) return generic(data?.error || 'Sign in to tailor approaches for this problem.');
      if (response.status === 429) return generic(data?.error || VISITOR_LIMIT_MESSAGE);
      if (!response.ok || !data) return generic(GENERIC_APPROACH_NOTE);
      if (data.source === 'fallback' || !Array.isArray(data.approaches)) {
        return generic(data.message || GENERIC_APPROACH_NOTE);
      }
      const parsed = parseApproachSuggestions(JSON.stringify({ approaches: data.approaches }));
      if (!parsed) return generic(GENERIC_APPROACH_NOTE);
      return { approaches: parsed, fallback: false, message: '' };
    } catch {
      return generic(GENERIC_APPROACH_NOTE);
    }
  }

  if (!args.apiKey.trim()) return generic(NEED_KEY_APPROACH_NOTE);

  try {
    const provider = getProvider(args.providerId);
    const model = args.model.trim() || provider.suggestions[0]?.id || '';
    const raw = await provider.complete({
      apiKey: args.apiKey,
      model,
      system: approachSystemPrompt(),
      user: approachUserPrompt(args.problemText),
      baseUrl: args.baseUrl,
    });
    const parsed = parseApproachSuggestions(raw);
    if (!parsed) return generic(GENERIC_APPROACH_NOTE);
    return { approaches: parsed, fallback: false, message: '' };
  } catch {
    return generic(GENERIC_APPROACH_NOTE);
  }
}
