import { describe, expect, it } from 'vitest';
import { MemoryCache } from '../cache/memory.js';
import { identifyProblem } from '../core/canonical.js';
import { demoEntries } from '../demos/catalog.js';
import { clearAttempts, loadAttempts, summarize } from '../scorecard.js';
import { resolveRequest } from './generate.js';
import { HostedCacheHit } from './hosted.js';
import { parseSolution } from './parse.js';
import { assertModel, type LlmProvider } from './providers.js';

const found = demoEntries().find((entry) => entry.approachId === 'hash-map');
if (!found) throw new Error('missing hash demo');
const hashed = found;

function draftJson(code: string) {
  return JSON.stringify({
    summary: 'Remember complements.',
    approachId: 'hash-map',
    approachLabel: 'Hash map',
    time: 'O(n)',
    space: 'O(n)',
    hook: 'REMEMBER THE COMPLEMENT',
    code,
    visualizeInput: hashed.visualizeInput,
    tests: hashed.tests.map((test) => ({ name: test.name, input: test.input, expected: test.expected })),
  });
}

function fakeProvider(replies: string[]): LlmProvider {
  return {
    id: 'openrouter',
    label: 'OpenRouter',
    keyHint: '',
    corsNote: '',
    defaultBaseUrl: 'https://example.test',
    suggestions: [],
    complete: async () => {
      const next = replies.shift();
      if (!next) throw new Error('no reply');
      return next;
    },
  };
}

describe('generation pipeline', () => {
  it('parses a fenced JSON draft', () => {
    const draft = parseSolution('```json\n' + draftJson(hashed.code) + '\n```', 'hash-map');
    expect(draft.approachId).toBe('hash-map');
    expect(draft.tests).toHaveLength(hashed.tests.length);
  });

  it('accepts any model id and rejects an empty one', () => {
    expect(assertModel('  my-lab/new-model-2099  ')).toBe('my-lab/new-model-2099');
    expect(() => assertModel('   ')).toThrow(/model id/);
  });

  it('retries once and records the scorecard when the first answer fails', async () => {
    clearAttempts();
    const wrong = hashed.code.replace('return [j, i];', 'return [-1, -1];');
    const provider = fakeProvider([draftJson(wrong), draftJson(hashed.code)]);
    const cache = new MemoryCache();
    const result = await resolveRequest({
      problemText: 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.',
      approachIds: ['hash-map'],
      models: [{ provider, model: 'lab/test-model', apiKey: 'test-key' }],
      cache,
    });
    expect(result.failures).toHaveLength(0);
    expect(result.generations[0].retries).toBe(1);
    expect(result.generations[0].firstTry).toBe(false);
    expect(result.generations[0].model).toBe('lab/test-model');
    const scores = summarize(loadAttempts());
    expect(scores[0]).toMatchObject({ model: 'lab/test-model', passes: 1, firstTryPasses: 0, retries: 1 });
  });

  it('reuses a cached generation and does not call the model', async () => {
    clearAttempts();
    let calls = 0;
    const provider = fakeProvider([]);
    provider.complete = async () => {
      calls += 1;
      return draftJson(hashed.code);
    };
    const cache = new MemoryCache();
    const text = 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.';
    const identity = identifyProblem(text);
    await cache.put({
      ...hashed,
      id: 'cached-hash',
      problemId: identity.id,
      aliases: identity.aliases,
      problemText: text,
      provider: 'openrouter',
      model: 'lab/test-model',
      createdAt: 5,
    });
    const result = await resolveRequest({
      problemText: text,
      approachIds: ['hash-map'],
      models: [{ provider, model: 'lab/test-model', apiKey: 'test-key' }],
      cache,
    });
    expect(calls).toBe(0);
    expect(result.generations[0].id).toBe('cached-hash');
    expect(loadAttempts()).toHaveLength(0);
  });

  it('calls a hosted provider with no API key', async () => {
    let calls = 0;
    const provider = fakeProvider([draftJson(hashed.code)]);
    provider.id = 'hosted';
    provider.label = 'Free (hosted)';
    provider.complete = async () => {
      calls += 1;
      return draftJson(hashed.code);
    };
    const result = await resolveRequest({
      problemText: 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.',
      approachIds: ['hash-map'],
      models: [{ provider, model: 'deepseek/deepseek-v4-flash', apiKey: '' }],
      cache: new MemoryCache(),
    });
    expect(calls).toBe(1);
    expect(result.failures).toHaveLength(0);
  });

  it('does not call a bring-your-own-key provider when the key is missing', async () => {
    let calls = 0;
    const provider = fakeProvider([]);
    provider.complete = async () => {
      calls += 1;
      return draftJson(hashed.code);
    };
    const result = await resolveRequest({
      problemText: 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.',
      approachIds: ['hash-map'],
      models: [{ provider, model: 'lab/test-model', apiKey: '   ' }],
      cache: new MemoryCache(),
    });
    expect(calls).toBe(0);
    expect(result.failures[0]?.message).toMatch(/Settings/);
  });

  it('uses the shared library before the model', async () => {
    let calls = 0;
    const provider = fakeProvider([]);
    provider.id = 'hosted';
    provider.complete = async () => {
      calls += 1;
      return draftJson(hashed.code);
    };
    const text = 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.';
    const identity = identifyProblem(text);
    const remote = {
      ...hashed,
      id: 'remote-hash',
      problemId: identity.id,
      aliases: identity.aliases,
      problemText: text,
      provider: 'hosted',
      model: 'deepseek/deepseek-v4-flash',
    };
    const result = await resolveRequest({
      problemText: text,
      approachIds: ['hash-map'],
      models: [{ provider, model: 'deepseek/deepseek-v4-flash', apiKey: '' }],
      cache: new MemoryCache(),
      shared: { lookup: async () => remote, store: async () => undefined },
    });
    expect(calls).toBe(0);
    expect(result.generations[0]?.id).toBe('remote-hash');
  });

  it('accepts a hosted cache hit thrown by the provider', async () => {
    const text = 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.';
    const identity = identifyProblem(text);
    const remote = {
      ...hashed,
      id: 'hit-hash',
      problemId: identity.id,
      aliases: identity.aliases,
      problemText: text,
      provider: 'hosted',
      model: 'deepseek/deepseek-v4-flash',
    };
    const provider = fakeProvider([]);
    provider.id = 'hosted';
    provider.complete = async () => {
      throw new HostedCacheHit(remote);
    };
    const result = await resolveRequest({
      problemText: text,
      approachIds: ['hash-map'],
      models: [{ provider, model: 'deepseek/deepseek-v4-flash', apiKey: '', skipCache: true }],
      cache: new MemoryCache(),
      force: true,
    });
    expect(result.failures).toHaveLength(0);
    expect(result.generations[0]?.id).toBe('hit-hash');
  });

  it('asks the model once more when the reply is not JSON', async () => {
    clearAttempts();
    let calls = 0;
    const provider = fakeProvider([]);
    provider.complete = async () => {
      calls += 1;
      if (calls === 1) return 'I inverted the tree, but this is prose, not JSON. 431 characters of explanation.';
      return draftJson(hashed.code);
    };
    const result = await resolveRequest({
      problemText: 'Find two different price indexes that add up to a budget in a brand new market stall problem about fruit.',
      approachIds: ['hash-map'],
      models: [{ provider, model: 'lab/test-model', apiKey: 'test-key' }],
      cache: new MemoryCache(),
    });
    expect(calls).toBe(2);
    expect(result.failures).toHaveLength(0);
    expect(result.generations[0]?.retries).toBe(0);
  });
});
