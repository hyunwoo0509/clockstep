import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAX_OUTPUT_TOKENS } from '../src/llm/hosted.js';
import { handleApproaches, handleGenerate, handleGenerations, handleQuota } from './handlers.js';
import { setSessionVerifierForTests } from './auth.js';
import type { ApiCall } from './http.js';
import { resetKvForTests } from './kv.js';

const board = { arrays: [], collections: [], grids: [], graphs: [], tables: [], variables: [] };

function frame(caption: string) {
  return { caption, cue: null, board };
}

function generation(frames = 3) {
  return {
    id: 'g1',
    problemId: 'lc:invert-binary-tree',
    aliases: ['text:abc12345'],
    problemTitle: 'Invert Binary Tree',
    problemText: 'Invert a binary tree and return the new root of that tree.',
    approachId: 'recursion',
    approachLabel: 'Recursion',
    summary: 'Swap children recursively.',
    time: 'O(n)',
    space: 'O(h)',
    hook: 'SWAP EVERY CHILD',
    code: 'function solve(input, viz) { viz.caption("swap"); viz.caption("left"); viz.caption("done"); return input; }',
    visualizeInput: { v: 1 },
    tests: [{ name: 'one', input: { v: 1 }, expected: { v: 1 }, passed: true, steps: frames }],
    trace: { events: [{ op: 'caption', text: 'swap' }], frames: Array.from({ length: frames }, (_, i) => frame(`step ${i}`)) },
    provider: 'hosted',
    model: 'deepseek/deepseek-v4-flash',
    steps: frames,
    firstTry: true,
    retries: 0,
    latencyMs: 12,
    createdAt: 1,
    score: 1,
  };
}

function call(method: string, path: string, body?: unknown, authorization: string | null = 'Bearer test-user'): ApiCall {
  return {
    method,
    url: new URL(path, 'https://clockstep.test'),
    ip: '203.0.113.9',
    authorization,
    json: async () => body ?? {},
  };
}

beforeEach(() => {
  setSessionVerifierForTests(async (token) => (token === 'test-user' ? 'user_test' : null));
});

afterEach(() => {
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GLOBAL_DAILY_LIMIT;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  setSessionVerifierForTests(null);
  resetKvForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('hosted API', () => {
  it('rejects models outside the allow list and does not spend quota', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const denied = await handleGenerate(call('POST', '/api/generate', { model: 'google/gemini-2.5-flash', system: 's', user: 'u' }));
    expect(denied.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    const quota = await handleQuota(call('GET', '/api/quota'));
    expect(quota.body).toMatchObject({ remaining: 10, limit: 10 });
    expect(JSON.stringify(denied.body)).not.toContain('203.0.113.9');
  });

  it('returns 401 when hosted generation has no session', async () => {
    const denied = await handleGenerate(call('POST', '/api/generate', { system: 'rules', user: 'problem' }, null));
    expect(denied.status).toBe(401);
    const approaches = await handleApproaches(call('POST', '/api/approaches', { problemText: 'two sum' }, null));
    expect(approaches.status).toBe(401);
    const quota = await handleQuota(call('GET', '/api/quota', undefined, null));
    expect(quota.status).toBe(401);
  });

  it('fails closed on Vercel when Upstash is missing', async () => {
    process.env.VERCEL = '1';
    const result = await handleGenerate(call('POST', '/api/generate', { system: 's', user: 'problem' }));
    expect(result.status).toBe(503);
  });

  it('caps tokens, then asks for Pro after the free lifetime', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    const bodies: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ''));
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
    }));
    for (let i = 0; i < 10; i++) {
      const result = await handleGenerate(call('POST', '/api/generate', { system: 'rules', user: 'problem', max_tokens: 99999 }));
      expect(result.status).toBe(200);
    }
    const blocked = await handleGenerate(call('POST', '/api/generate', { system: 'rules', user: 'problem' }));
    expect(blocked.status).toBe(402);
    expect(blocked.body).toMatchObject({ remaining: 0, plan: 'free' });
    expect(JSON.stringify(blocked.body)).toMatch(/free generations/);
    const sent = JSON.parse(bodies[0] ?? '{}') as { max_tokens?: number; model?: string; response_format?: { type?: string } };
    expect(sent.max_tokens).toBe(MAX_OUTPUT_TOKENS);
    expect(sent.model).toBe('deepseek/deepseek-v4-flash');
    expect(sent.response_format).toEqual({ type: 'json_object' });
    expect(bodies[0]).not.toContain('test-key');
  });

  it('serves a stored generation without calling the model', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const saved = await handleGenerations(call('POST', '/api/generations', generation()));
    expect(saved.status).toBe(200);
    const hit = await handleGenerate(
      call('POST', '/api/generate', {
        system: 'rules',
        user: 'problem',
        problemId: 'text:abc12345',
        approachId: 'recursion',
      }),
    );
    expect(hit.status).toBe(200);
    expect(hit.body).toMatchObject({ cached: true });
    expect(fetchMock).not.toHaveBeenCalled();
    const quota = await handleQuota(call('GET', '/api/quota'));
    expect(quota.body).toMatchObject({ remaining: 10 });
    const worse = await handleGenerations(call('POST', '/api/generations', generation(8)));
    expect(worse.body).toMatchObject({ stored: false });
  });

  it('rejects a generation that did not pass', async () => {
    const bad = generation();
    (bad.tests[0] as { passed: boolean }).passed = false;
    const result = await handleGenerations(call('POST', '/api/generations', bad));
    expect(result.status).toBe(400);
  });

  it('uses model approaches for the pasted problem and caches them', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    const reply = JSON.stringify({
      approaches: [
        { id: 'recursion', label: 'Recursion', blurb: 'Swap the children of every node.' },
        { id: 'iterative-stack', label: 'Stack', blurb: 'Swap nodes with an explicit stack.' },
      ],
    });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const problem = 'Invert a binary tree. Given the root, swap every left and right child and return the new root.';
    const first = await handleApproaches(call('POST', '/api/approaches', { problemText: problem }));
    const second = await handleApproaches(call('POST', '/api/approaches', { problemText: problem }));
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ source: 'model' });
    const ids = (first.body as { approaches: { id: string }[] }).approaches.map((item) => item.id);
    expect(ids).toEqual(['recursion', 'iterative-stack']);
    expect(ids).not.toContain('two-pointers');
    expect(second.body).toMatchObject({ source: 'cache' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back when the suggestion call is not configured', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = await handleApproaches(
      call('POST', '/api/approaches', { problemText: 'Invert a binary tree and return the root after swapping children.' }),
    );
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ source: 'fallback' });
  });

  it('keeps the SPA rewrite off /api', () => {
    const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      framework: string;
      buildCommand: string;
      outputDirectory: string;
      rewrites: { source: string; destination: string }[];
    };
    expect(vercel.framework).toBe('vite');
    expect(vercel.buildCommand).toBe('npm run build');
    expect(vercel.outputDirectory).toBe('dist');
    expect(vercel.rewrites[0]?.source).toContain('?!api/');
    expect(vercel.rewrites[0]?.destination).toBe('/index.html');
  });
});
