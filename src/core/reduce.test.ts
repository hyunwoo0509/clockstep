import { describe, expect, it } from 'vitest';
import { reduceEvents } from './reduce.js';
import { validateTrace } from './validate.js';
import type { VizEvent } from './types.js';

describe('trace reducer', () => {
  it('turns captions into frames and replays swaps', () => {
    const events: VizEvent[] = [
      { op: 'array', name: 'a', values: [3, 1] },
      { op: 'caption', text: 'Start.' },
      { op: 'compare', name: 'a', i: 0, j: 1 },
      { op: 'caption', text: 'Compare the pair.' },
      { op: 'swap', name: 'a', i: 0, j: 1 },
      { op: 'caption', text: 'Swap them.' },
    ];
    const trace = validateTrace(events);
    expect(trace.frames).toHaveLength(3);
    expect(trace.frames[2].board.arrays[0].values).toEqual([1, 3]);
    expect(trace.frames[1].board.arrays[0].roles).toEqual(['compare', 'compare']);
    expect(trace.frames[1].cue).not.toBeNull();
  });

  it('keeps a hash map, a queue, and a graph addressable', () => {
    const frames = reduceEvents([
      { op: 'hash', name: 'seen' },
      { op: 'put', name: 'seen', key: '4', value: '0' },
      { op: 'queue', name: 'frontier' },
      { op: 'enqueue', name: 'frontier', value: '0,0' },
      { op: 'graph', name: 'g', nodes: [{ id: 'A' }, { id: 'B' }], edges: [{ from: 'A', to: 'B', weight: 2 }] },
      { op: 'visit', name: 'g', id: 'A', mark: 'current' },
      { op: 'caption', text: 'Structures are on the board.' },
    ]);
    const board = frames[0].board;
    expect(board.collections.find((item) => item.name === 'seen')?.pairs[0]).toMatchObject({ k: '4', v: '0' });
    expect(board.collections.find((item) => item.name === 'frontier')?.pairs).toHaveLength(1);
    expect(board.graphs[0].nodes).toHaveLength(2);
    expect(board.graphs[0].edges[0].weight).toBe('2');
  });

  it('rejects a pointer that walks off the array', () => {
    expect(() =>
      reduceEvents([
        { op: 'array', name: 'a', values: [1] },
        { op: 'pointer', name: 'a', label: 'i', index: 4 },
        { op: 'caption', text: 'Too far.' },
      ]),
    ).toThrow(/outside/);
  });
});
