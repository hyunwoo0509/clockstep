import { describe, expect, it } from 'vitest';
import { getProvider } from './providers.js';
import { approachSystemPrompt, parseApproachSuggestions } from './suggest.js';
import { DEFAULT_SETTINGS, missingProviderKey } from '../settings.js';

describe('approach suggestions', () => {
  it('keeps a tree-shaped reply and drops the generic chip list', () => {
    const parsed = parseApproachSuggestions(
      '```json\n{"approaches":[{"id":"Recursion","label":"Recursion","blurb":"Swap the children of every node."},{"id":"BFS / DFS","label":"Breadth-first","blurb":"Walk level by level and swap as you go."}]}\n```',
    );
    expect(parsed?.map((item) => item.id)).toEqual(['recursion', 'bfs-dfs']);
    expect(parsed?.some((item) => item.id === 'two-pointers')).toBe(false);
  });

  it('returns null for a reply that is not 2 to 4 real approaches', () => {
    expect(parseApproachSuggestions('not json')).toBeNull();
    expect(parseApproachSuggestions('{"approaches":[{"id":"only","label":"Only","blurb":"Too alone to offer a choice."}]}')).toBeNull();
  });

  it('tells the model not to suggest techniques that do not fit', () => {
    expect(approachSystemPrompt()).toMatch(/two pointers/i);
    expect(approachSystemPrompt()).toMatch(/THIS problem/);
  });
});

describe('hosted presets', () => {
  it('replaces the retired OpenRouter Gemini preset', () => {
    const ids = getProvider('openrouter').suggestions.map((item) => item.id);
    expect(ids).toEqual(['deepseek/deepseek-v4-flash', 'openai/gpt-5-mini']);
    expect(ids).not.toContain('google/gemini-2.5-flash');
    expect(getProvider('hosted').suggestions[0]?.id).toBe('deepseek/deepseek-v4-flash');
  });

  it('sends a missing bring-your-own-key to settings and lets hosted run without one', () => {
    expect(DEFAULT_SETTINGS.defaultProvider).toBe('hosted');
    expect(missingProviderKey('hosted', DEFAULT_SETTINGS)).toBe(false);
    expect(missingProviderKey('openai', DEFAULT_SETTINGS)).toBe(true);
    expect(missingProviderKey('openrouter', { ...DEFAULT_SETTINGS, keys: { openrouter: 'sk-or-test' } })).toBe(false);
  });
});
