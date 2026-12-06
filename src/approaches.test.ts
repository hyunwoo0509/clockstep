import { describe, expect, it } from 'vitest';
import { expandApproaches, pickerOptions } from './approaches.js';

describe('approach picker', () => {
  it('uses suggested approaches for show-several instead of brute force and two pointers', () => {
    const suggested = [
      { id: 'recursion', label: 'Recursion', blurb: 'Swap the children of every node.' },
      { id: 'bfs', label: 'Breadth-first', blurb: 'Walk level by level and swap as you go.' },
    ];
    expect(pickerOptions(suggested).map((item) => item.id)).toEqual(['auto', 'several', 'recursion', 'bfs']);
    expect(expandApproaches(['several'], ['recursion', 'bfs'])).toEqual(['recursion', 'bfs']);
    expect(expandApproaches(['recursion'], ['recursion', 'bfs'])).toEqual(['recursion']);
  });

  it('falls back to the generic list only when there are no suggestions', () => {
    expect(pickerOptions(null).map((item) => item.id)).toContain('two-pointers');
    expect(expandApproaches(['several'])).toEqual(['brute-force', 'optimal']);
  });
});
