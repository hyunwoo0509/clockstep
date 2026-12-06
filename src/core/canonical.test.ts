import { describe, expect, it } from 'vitest';
import { fnv1a, identifyProblem, tokenSimilarity } from './canonical.js';

describe('problem identity', () => {
  it('reads a leetcode number and slug as aliases of one id', () => {
    const identity = identifyProblem('LeetCode 1. Two prices\nhttps://leetcode.com/problems/two-sum/');
    expect(identity.id).toBe('lc:1');
    expect(identity.source).toBe('leetcode');
    expect(identity.aliases).toContain('lc:two-sum');
  });

  it('hashes original wording when no catalog id is present', () => {
    const identity = identifyProblem('Count the ways a frog can hop stones.');
    expect(identity.id).toBe(`text:${fnv1a(identity.normalized)}`);
    expect(identity.source).toBe('text');
  });

  it('scores a near-duplicate higher than an unrelated prompt', () => {
    const base = 'Find two indexes in a list of prices that add up to a budget and return them.';
    const close = 'Find two indexes in a list of prices which add up to a budget. Return the indexes.';
    const other = 'Count how many ways a frog can hop along a line of stones.';
    expect(tokenSimilarity(base, close)).toBeGreaterThan(tokenSimilarity(base, other));
    expect(tokenSimilarity(base, close)).toBeGreaterThan(0.62);
  });
});
