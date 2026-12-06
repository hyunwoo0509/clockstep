import { describe, expect, it } from 'vitest';
import { MemoryCache } from './memory.js';
import { approachMatches, bestOf, fuzzyCandidates, scoreOf } from './policy.js';
import { RemoteSharedCache } from './remote.js';
import type { CachedGeneration } from './types.js';
import { demoEntries } from '../demos/catalog.js';

function entry(patch: Partial<CachedGeneration>): CachedGeneration {
  const base = demoEntries()[0];
  return { ...base, id: patch.id ?? base.id, ...patch };
}

describe('cache policy', () => {
  it('prefers a passing shorter trace', () => {
    const tests = [{ passed: true }, { passed: true }];
    expect(scoreOf(10, tests)).toBeGreaterThan(scoreOf(40, tests));
    const best = bestOf([
      entry({ id: 'long', steps: 40, score: scoreOf(40, tests) }),
      entry({ id: 'short', steps: 10, score: scoreOf(10, tests), approachId: 'hash-map' }),
    ]);
    expect(best?.id).toBe('short');
  });

  it('treats optimal as any non-brute cached approach', () => {
    expect(approachMatches(entry({ approachId: 'hash-map' }), 'optimal')).toBe(true);
    expect(approachMatches(entry({ approachId: 'brute-force' }), 'optimal')).toBe(false);
  });

  it('asks before reusing a near-duplicate and stores rows in memory', async () => {
    const cache = new MemoryCache();
    const saved = entry({
      id: 'prices',
      problemId: 'text:prices',
      problemText: 'Find two indexes in a list of prices that add up to a shopper budget and return those indexes.',
    });
    await cache.put(saved);
    const hits = fuzzyCandidates(
      await cache.list(),
      'Find two indexes in a list of prices that add up to a shopper budget. Return those indexes.',
      [],
    );
    expect(hits[0]?.entry.id).toBe('prices');
    expect(hits[0]?.score).toBeGreaterThan(0.62);
  });

  it('documents the remote adapter without calling a server', async () => {
    const remote = new RemoteSharedCache('https://cache.example');
    await expect(remote.getVideo('x')).resolves.toBeNull();
    expect(() => remote.list()).toThrow(/GET \/v1\/generations/);
  });
});
