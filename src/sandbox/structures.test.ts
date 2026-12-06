import { describe, expect, it } from 'vitest';
import { executeSolution } from './execute.js';
import { asGraph, asLevel, asList, asTree, asValues, sameAnswer, type TreeNode } from './structures.js';

function invert(node: TreeNode | null): TreeNode | null {
  if (!node) return null;
  const left = invert(node.left);
  const right = invert(node.right);
  node.left = right;
  node.right = left;
  return node;
}

describe('tree, list, and graph shapes', () => {
  it('round-trips level-order trees, including a left skew', () => {
    expect(asLevel(asTree([4, 2, 7, 1, 3, 6, 9]))).toEqual([4, 2, 7, 1, 3, 6, 9]);
    expect(asLevel(asTree([1, 2, null, 3]))).toEqual([1, 2, null, 3]);
    expect(asLevel(invert(asTree([4, 2, 7, 1, 3, 6, 9])))).toEqual([4, 7, 2, 9, 6, 3, 1]);
    expect(asLevel(invert(asTree([1, 2, null, 3])))).toEqual([1, null, 2, null, 3]);
  });

  it('treats a TreeNode and its level-order array as the same answer', () => {
    const tree = asTree([4, 7, 2, 9, 6, 3, 1]);
    expect(sameAnswer(tree, [4, 7, 2, 9, 6, 3, 1])).toBe(true);
    expect(sameAnswer([1, null, 2, null, 3], asTree([1, null, 2, null, 3]))).toBe(true);
    expect(sameAnswer([0, 1], [1, 0])).toBe(false);
  });

  it('treats a linked list and its value array as the same answer', () => {
    expect(asValues(asList([1, 2, 3]))).toEqual([1, 2, 3]);
    expect(sameAnswer(asList([3, 2, 1]), [3, 2, 1])).toBe(true);
    expect(sameAnswer(asList([1, 2]), [2, 1])).toBe(false);
  });

  it('treats an edge list and an adjacency map as the same graph', () => {
    const edges = { nodes: ['a', 'b'], edges: [['a', 'b']] };
    const adjacency = { a: ['b'], b: [] };
    expect(asGraph(edges)).toEqual(asGraph(adjacency));
    expect(sameAnswer(edges, adjacency)).toBe(true);
    expect(sameAnswer(edges, { a: ['c'], c: [] })).toBe(false);
  });

  it('exposes the same helpers inside solve', () => {
    const run = executeSolution(
      `function solve(input, viz) {
        viz.caption('Build the tree.');
        viz.caption('Read it back.');
        viz.caption('Level order matches.');
        return asLevel(asTree(input));
      }`,
      [{ name: 'round', input: [4, 2, 7, 1, 3, 6, 9], expected: [4, 2, 7, 1, 3, 6, 9] }],
      { visualizeInput: [4, 2, 7, 1, 3, 6, 9] },
    );
    expect(run.results[0]?.passed).toBe(true);
    expect(run.compileError).toBeUndefined();
  });
});
