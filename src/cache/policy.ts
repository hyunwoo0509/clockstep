import { FUZZY_THRESHOLD, tokensOf, tokenSimilarity } from '../core/canonical.js';
import type { CachedGeneration } from './types.js';

export function scoreOf(steps: number, tests: { passed: boolean }[]): number {
  const total = tests.length || 1;
  const passed = tests.filter((test) => test.passed).length;
  return (passed / total) * 1000 - Math.min(steps, 800) / 20;
}

export function bestOf(entries: CachedGeneration[]): CachedGeneration | null {
  if (entries.length === 0) return null;
  return [...entries].sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)[0];
}

export function matchesProblem(entry: CachedGeneration, ids: string[]): boolean {
  if (ids.includes(entry.problemId)) return true;
  return entry.aliases.some((alias) => ids.includes(alias));
}

export function approachMatches(entry: CachedGeneration, approachId: string): boolean {
  if (approachId === 'auto') return true;
  if (approachId === 'optimal') return entry.approachId !== 'brute-force' && entry.approachId !== 'auto';
  return entry.approachId === approachId;
}

export interface FuzzyHit {
  entry: CachedGeneration;
  score: number;
}

export function fuzzyCandidates(entries: CachedGeneration[], text: string, excludeIds: string[]): FuzzyHit[] {
  if (tokensOf(text).length < 8) return [];
  const bestByProblem = new Map<string, FuzzyHit>();
  for (const entry of entries) {
    if (excludeIds.includes(entry.problemId) || entry.aliases.some((alias) => excludeIds.includes(alias))) continue;
    if (tokensOf(entry.problemText).length < 8) continue;
    const score = tokenSimilarity(text, entry.problemText);
    const current = bestByProblem.get(entry.problemId);
    if (!current || score > current.score) bestByProblem.set(entry.problemId, { entry, score });
  }
  return [...bestByProblem.values()]
    .filter((hit) => hit.score >= FUZZY_THRESHOLD)
    .sort((a, b) => b.score - a.score);
}
