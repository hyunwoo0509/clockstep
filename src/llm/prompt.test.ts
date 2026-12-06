import { describe, expect, it } from 'vitest';
import { retryPrompt, systemPrompt } from './prompt.js';
import { createRecorder } from '../sandbox/api.js';
import { executeSolution } from '../sandbox/execute.js';

describe('viz contract in the prompt', () => {
  it('tells the model that viz calls return undefined and shows a real Map', () => {
    const guide = systemPrompt();
    expect(guide).toMatch(/returns undefined/i);
    expect(guide).toMatch(/real Map/);
    expect(guide).toContain('var j = seen.get(need)');
    expect(guide).toContain('asTree(input)');
    expect(guide).toContain('asLevel(out)');
    expect(guide).toContain('asList(input)');
    expect(guide).toContain('Do not write "const j = viz.lookup(...)');
    expect(guide).toMatch(/return \[j, i\]/);
  });

  it('sends the failing test back and names the viz mistake', () => {
    const prompt = retryPrompt('Two sum', 'hash-map', 'function solve(){ return []; }', 'pair: Expected [0,1] but got [].');
    expect(prompt).toContain('Expected [0,1] but got []');
    expect(prompt).toMatch(/return undefined/i);
  });
});

describe('viz return values', () => {
  it('records a lookup and returns undefined', () => {
    const { viz, events } = createRecorder();
    expect(viz.put('seen', 2, 0)).toBeUndefined();
    expect(viz.lookup('seen', 2)).toBeUndefined();
    expect(viz.pop('stack')).toBeUndefined();
    expect(viz.dequeue('queue')).toBeUndefined();
    expect(events.map((event) => event.op)).toEqual(['put', 'lookup', 'pop', 'dequeue']);
  });

  it('does not treat viz.lookup as the stored index', () => {
    const code = `function solve(input, viz) {
      viz.array('nums', input.nums);
      viz.hash('seen');
      viz.caption('Start.');
      viz.caption('Scan.');
      viz.caption('Remember.');
      for (var i = 0; i < input.nums.length; i++) {
        var need = input.target - input.nums[i];
        var j = viz.lookup('seen', need);
        if (j !== undefined) return [j, i];
        viz.put('seen', input.nums[i], i);
        viz.caption('Store ' + i + '.');
      }
      viz.caption('Done.');
      return [];
    }`;
    const run = executeSolution(code, [{ name: 'pair', input: { nums: [2, 7], target: 9 }, expected: [0, 1] }], {
      visualizeInput: { nums: [2, 7], target: 9 },
    });
    expect(run.results[0]?.passed).toBe(false);
    expect(run.results[0]?.error).toMatch(/Expected \[0,1\] but got \[\]/);
  });
});
