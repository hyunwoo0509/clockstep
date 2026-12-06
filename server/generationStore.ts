import { approachMatches, bestOf, scoreOf } from '../src/cache/policy.js';
import type { CachedGeneration } from '../src/cache/types.js';
import { MAX_CODE_CHARS, MIN_FRAMES, MIN_PROBLEM_CHARS } from '../src/core/types.js';
import type { Kv } from './kv.js';

const MAX_JSON_CHARS = 250_000;
const GEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const ID_RE = /^(?:lc|text|demo):[a-z0-9:_-]{1,96}$/;
const APPROACH_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BOARD_KEYS = ['arrays', 'collections', 'grids', 'graphs', 'tables', 'variables'] as const;

export function isProblemId(value: string): boolean {
  return ID_RE.test(value);
}

export function isApproachId(value: string): boolean {
  return APPROACH_RE.test(value) && value.length <= 40;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function shortText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  return text;
}

export function sanitizeGeneration(input: unknown): { ok: true; generation: CachedGeneration } | { ok: false; error: string } {
  const record = asRecord(input);
  if (!record) return { ok: false, error: 'Generation must be a JSON object.' };

  const problemId = shortText(record.problemId, 100);
  if (!problemId || !isProblemId(problemId)) return { ok: false, error: 'problemId must look like lc:two-sum or text:<hash>.' };

  const approachId = shortText(record.approachId, 40);
  if (!approachId || !isApproachId(approachId)) return { ok: false, error: 'approachId must be a short kebab-case slug.' };

  const aliases: string[] = [];
  if (record.aliases != null) {
    if (!Array.isArray(record.aliases) || record.aliases.length > 6) return { ok: false, error: 'aliases must be a short list of problem ids.' };
    for (const alias of record.aliases) {
      if (typeof alias !== 'string' || !isProblemId(alias)) return { ok: false, error: 'Each alias must be a problem id.' };
      if (alias !== problemId && !aliases.includes(alias)) aliases.push(alias);
    }
  }

  const code = typeof record.code === 'string' ? record.code : '';
  if (code.length < 16 || code.length > MAX_CODE_CHARS || !code.includes('function solve')) {
    return { ok: false, error: 'code must be a solve function within the size limit.' };
  }

  const tests = record.tests;
  if (!Array.isArray(tests) || tests.length < 1 || tests.length > 8) return { ok: false, error: 'tests must be 1 to 8 cases.' };
  const cleanTests = [];
  for (const test of tests) {
    const item = asRecord(test);
    if (!item || typeof item.name !== 'string' || !item.name.trim()) return { ok: false, error: 'Each test needs a name.' };
    if (item.passed !== true) return { ok: false, error: 'Only a fully passing run can be stored.' };
    cleanTests.push({
      name: item.name.slice(0, 80),
      input: item.input,
      expected: item.expected,
      passed: true as const,
      ...(item.actual !== undefined ? { actual: item.actual } : {}),
      steps: typeof item.steps === 'number' ? item.steps : 0,
    });
  }

  const trace = asRecord(record.trace);
  if (!trace || !Array.isArray(trace.frames)) return { ok: false, error: 'trace.frames is required.' };
  if (trace.frames.length < MIN_FRAMES || trace.frames.length > 400) {
    return { ok: false, error: `A stored trace needs ${MIN_FRAMES} to 400 frames.` };
  }
  const frames = [];
  for (const frame of trace.frames) {
    const item = asRecord(frame);
    const board = item ? asRecord(item.board) : null;
    const caption = item ? shortText(item.caption, 240) : null;
    if (!item || !caption || !board || !BOARD_KEYS.every((key) => Array.isArray(board[key]))) {
      return { ok: false, error: 'Each frame needs a caption and a board.' };
    }
    frames.push({ caption, cue: item.cue ?? null, board });
  }
  const events = Array.isArray(trace.events) ? trace.events.slice(0, 2000) : [];

  const problemText = typeof record.problemText === 'string' ? record.problemText.slice(0, 8000) : '';
  if (problemText.trim().length < MIN_PROBLEM_CHARS) return { ok: false, error: 'problemText is required.' };

  const generation: CachedGeneration = {
    id: shortText(record.id, 80) ?? `shared-${problemId}-${approachId}`,
    problemId,
    aliases,
    problemTitle: shortText(record.problemTitle, 80) ?? problemId,
    problemText,
    approachId,
    approachLabel: shortText(record.approachLabel, 40) ?? approachId,
    summary: shortText(record.summary, 400) ?? '',
    time: shortText(record.time, 40) ?? '',
    space: shortText(record.space, 40) ?? '',
    hook: shortText(record.hook, 42) ?? approachId.toUpperCase(),
    code,
    visualizeInput: record.visualizeInput ?? null,
    tests: cleanTests,
    trace: { events, frames } as unknown as CachedGeneration['trace'],
    provider: shortText(record.provider, 40) ?? 'hosted',
    model: shortText(record.model, 120) ?? 'shared',
    steps: frames.length,
    firstTry: record.firstTry === true,
    retries: typeof record.retries === 'number' ? Math.max(0, Math.min(5, Math.floor(record.retries))) : 0,
    latencyMs: typeof record.latencyMs === 'number' ? Math.max(0, record.latencyMs) : 0,
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
    score: scoreOf(frames.length, cleanTests),
  };

  if (JSON.stringify(generation).length > MAX_JSON_CHARS) return { ok: false, error: 'Generation is too large to store.' };
  return { ok: true, generation };
}

function genKey(problemId: string, approachId: string): string {
  return `gen:${problemId}:${approachId}`;
}

function indexKey(problemId: string): string {
  return `genidx:${problemId}`;
}

async function readIndex(kv: Kv, problemId: string): Promise<string[]> {
  const raw = await kv.get(indexKey(problemId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && isApproachId(item));
  } catch {
    return [];
  }
}

async function readOne(kv: Kv, problemId: string, approachId: string): Promise<CachedGeneration | null> {
  const raw = await kv.get(genKey(problemId, approachId));
  if (!raw) return null;
  try {
    const parsed = sanitizeGeneration(JSON.parse(raw));
    return parsed.ok ? parsed.generation : null;
  } catch {
    return null;
  }
}

export async function lookupGeneration(kv: Kv, problemId: string, approachId: string): Promise<CachedGeneration | null> {
  if (!isProblemId(problemId)) return null;
  if (approachId !== 'auto' && approachId !== 'optimal' && approachId !== 'several') {
    if (!isApproachId(approachId)) return null;
    return readOne(kv, problemId, approachId);
  }
  const ids = await readIndex(kv, problemId);
  const entries: CachedGeneration[] = [];
  for (const id of ids) {
    const entry = await readOne(kv, problemId, id);
    if (entry && approachMatches(entry, approachId === 'several' ? 'auto' : approachId)) entries.push(entry);
  }
  return bestOf(entries);
}

export async function writeGeneration(kv: Kv, generation: CachedGeneration): Promise<'stored' | 'kept-better'> {
  const ids = [generation.problemId, ...generation.aliases.filter((alias) => alias !== generation.problemId)];
  const existing = await readOne(kv, generation.problemId, generation.approachId);
  if (existing && existing.score > generation.score) return 'kept-better';
  const payload = JSON.stringify(generation);
  for (const id of ids) {
    await kv.set(genKey(id, generation.approachId), payload, GEN_TTL_SECONDS);
    const index = new Set(await readIndex(kv, id));
    index.add(generation.approachId);
    await kv.set(indexKey(id), JSON.stringify([...index]), GEN_TTL_SECONDS);
  }
  return 'stored';
}
