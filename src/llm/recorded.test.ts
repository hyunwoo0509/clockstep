import { describe, expect, it, vi } from 'vitest';
import { parseSolution } from './parse.js';
import { executeSolution } from '../sandbox/execute.js';

const invertCode = `function solve(input, viz) {
  var root = asTree(input);
  var nodes = [], edges = [];
  function collect(node, id) {
    if (!node) return;
    nodes.push({ id: id, label: String(node.val) });
    if (node.left) { edges.push({ from: id, to: id + "L" }); collect(node.left, id + "L"); }
    if (node.right) { edges.push({ from: id, to: id + "R" }); collect(node.right, id + "R"); }
  }
  collect(root, "r");
  viz.graph("tree", nodes, edges);
  viz.caption("The tree before swapping children.");
  function invert(node, id) {
    if (!node) return null;
    viz.visit("tree", id, "current", String(node.val));
    viz.caption("Swap children of " + node.val + ".");
    var left = node.left, right = node.right;
    node.left = invert(right, id + "R");
    node.right = invert(left, id + "L");
    return node;
  }
  var out = invert(root, "r");
  viz.caption("Every left and right child has swapped.");
  viz.caption("Level order of the inverted tree.");
  return asLevel(out);
}`;

const invertReply = {
  summary: 'Swap every left and right child.',
  approachId: 'recursive-dfs',
  approachLabel: 'Recursive DFS',
  time: 'O(n)',
  space: 'O(h)',
  hook: 'SWAP EVERY CHILD',
  code: invertCode,
  visualizeInput: [4, 2, 7, 1, 3, 6, 9],
  tests: [
    { name: 'Example 1', input: [4, 2, 7, 1, 3, 6, 9], expected: [4, 7, 2, 9, 6, 3, 1] },
    { name: 'left-skewed', input: [1, 2, null, 3], expected: [1, null, 2, null, 3] },
    { name: 'empty', input: [], expected: [] },
  ],
};

const listCode = `function solve(input, viz) {
  var values = input.slice();
  viz.array("list", values.map(function (value) { return Number(value); }));
  viz.caption("The list points forward.");
  var head = asList(input);
  var prev = null;
  while (head) {
    viz.caption("Move " + head.val + " behind the reversed prefix.");
    var next = head.next;
    head.next = prev;
    prev = head;
    head = next;
  }
  viz.caption("The arrows point the other way.");
  viz.caption("Read the reversed values.");
  return asValues(prev);
}`;

const listReply = {
  summary: 'Reverse the next pointers.',
  approachId: 'iterative',
  approachLabel: 'Iterative',
  time: 'O(n)',
  space: 'O(1)',
  hook: 'FLIP EVERY POINTER',
  code: listCode,
  visualizeInput: [1, 2, 3],
  tests: [
    { name: 'three', input: [1, 2, 3], expected: [3, 2, 1] },
    { name: 'one', input: [1], expected: [1] },
    { name: 'empty', input: [], expected: [] },
  ],
};

function messy(payload: unknown): string {
  return `Here is the animation. {note: "ignore this brace"}\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`\nI can explain more if you want.`;
}

describe('recorded model outputs', () => {
  it('parses a fenced invert-tree reply and passes level-order tests', () => {
    const draft = parseSolution(messy(invertReply), 'recursive-dfs');
    const run = executeSolution(draft.code, draft.tests, { visualizeInput: draft.visualizeInput });
    expect(run.compileError).toBeUndefined();
    expect(run.results.map((test) => test.error ?? 'ok')).toEqual(['ok', 'ok', 'ok']);
    expect(run.trace?.frames.length).toBeGreaterThanOrEqual(3);
  });

  it('parses a fenced linked-list reply and passes', () => {
    const draft = parseSolution(messy(listReply), 'iterative');
    const run = executeSolution(draft.code, draft.tests, { visualizeInput: draft.visualizeInput });
    expect(run.results.every((test) => test.passed)).toBe(true);
    expect(run.trace?.frames.length).toBeGreaterThanOrEqual(3);
  });

  it('still passes when viz.visit uses a value that was never registered', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const run = executeSolution(
      `function solve(input, viz) {
        var root = asTree(input);
        viz.visit("tree", String(root.val), "current", String(root.val));
        viz.caption("At the root.");
        viz.caption("Swap the children.");
        viz.caption("Walk finished.");
        viz.caption("Return level order.");
        function invert(node) {
          if (!node) return null;
          var left = node.left, right = node.right;
          node.left = invert(right);
          node.right = invert(left);
          return node;
        }
        return asLevel(invert(root));
      }`,
      [{ name: 'Example 1', input: [4, 2, 7, 1, 3, 6, 9], expected: [4, 7, 2, 9, 6, 3, 1] }],
      { visualizeInput: [4, 2, 7, 1, 3, 6, 9] },
    );
    expect(run.results[0]?.passed).toBe(true);
    expect(run.compileError).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
