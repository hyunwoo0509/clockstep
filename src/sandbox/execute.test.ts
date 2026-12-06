import { describe, expect, it } from 'vitest';
import { executeSolution } from './execute.js';

const pair = `function solve(input, viz) {
  var nums = input.nums;
  var target = input.target;
  viz.array('nums', nums);
  viz.caption('Scan the list.');
  for (var i = 0; i < nums.length; i++) {
    for (var j = i + 1; j < nums.length; j++) {
      viz.compare('nums', i, j);
      viz.caption(nums[i] + ' and ' + nums[j] + '.');
      if (nums[i] + nums[j] === target) {
        viz.mark('nums', i, 'found');
        viz.mark('nums', j, 'found');
        viz.caption('Found the pair.');
        return [i, j];
      }
    }
  }
  viz.caption('No pair.');
  return [-1, -1];
}`;

describe('sandbox runner', () => {
  it('checks outputs and returns a trace for the visualized input', () => {
    const run = executeSolution(
      pair,
      [
        { name: 'hit', input: { nums: [1, 4], target: 5 }, expected: [0, 1] },
        { name: 'miss', input: { nums: [1, 2], target: 9 }, expected: [-1, -1] },
      ],
      { visualizeInput: { nums: [1, 4], target: 5 } },
    );
    expect(run.results.every((result) => result.passed)).toBe(true);
    expect(run.trace?.frames.length).toBeGreaterThanOrEqual(3);
    expect(run.trace?.frames.at(-1)?.board.arrays[0].roles).toContain('found');
  });

  it('reports a wrong answer without throwing', () => {
    const run = executeSolution(pair, [{ name: 'bad', input: { nums: [1, 1], target: 2 }, expected: [1, 0] }], {
      visualizeInput: { nums: [1, 1], target: 2 },
    });
    expect(run.results[0].passed).toBe(false);
    expect(run.results[0].error).toMatch(/Expected/);
  });

  it('stops a runaway visualization at the step cap', () => {
    const run = executeSolution(
      `function solve(input, viz) {
        viz.array('a', [1, 2, 3]);
        for (var i = 0; i < 10000; i++) viz.caption('again ' + i);
        return 1;
      }`,
      [{ name: 'cap', input: {}, expected: 1 }],
      { stepCap: 30, visualizeInput: {} },
    );
    expect(run.results[0].passed).toBe(false);
    expect(run.results[0].error).toMatch(/Step cap/);
  });
});
