import { identityKeys, identifyProblem } from '../core/canonical.js';
import { executeSolution, type TestCase } from '../sandbox/execute.js';
import { scoreOf } from '../cache/policy.js';
import type { CachedGeneration } from '../cache/types.js';

export interface DemoSpec {
  problemId: string;
  title: string;
  text: string;
  approachId: string;
  approachLabel: string;
  summary: string;
  time: string;
  space: string;
  hook: string;
  code: string;
  visualizeInput: unknown;
  tests: TestCase[];
}

const shelf: DemoSpec = {
  problemId: 'demo:shelf',
  title: 'Sorted shelf lookup',
  text: `A library shelf stores book ids in strictly increasing order. Given the ids and a target id, return the index of the target, or -1 when the book is not on the shelf. You may use the sorted order.`,
  approachId: 'binary-search',
  approachLabel: 'Binary search',
  summary: 'Keep a low and high index and discard half of the remaining shelf at every step.',
  time: 'O(log n)',
  space: 'O(1)',
  hook: 'HALVE THE SHELF',
  visualizeInput: { ids: [2, 5, 8, 11, 14, 19, 23, 28, 31, 36, 40], target: 23 },
  tests: [
    { name: 'middle of the shelf', input: { ids: [2, 5, 8, 11, 14, 19, 23, 28, 31, 36, 40], target: 23 }, expected: 6 },
    { name: 'first book', input: { ids: [2, 5, 8, 11, 14, 19, 23, 28, 31, 36, 40], target: 2 }, expected: 0 },
    { name: 'last book', input: { ids: [2, 5, 8, 11], target: 11 }, expected: 3 },
    { name: 'missing book', input: { ids: [2, 5, 8, 11, 14], target: 4 }, expected: -1 },
  ],
  code: `function solve(input, viz) {
  var ids = input.ids;
  var target = input.target;
  viz.array('ids', ids);
  viz.var('target', target);
  viz.caption('The shelf is sorted. Cut the range in half.');
  var lo = 0;
  var hi = ids.length - 1;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    viz.pointer('ids', 'lo', lo);
    viz.pointer('ids', 'hi', hi);
    viz.pointer('ids', 'mid', mid);
    viz.mark('ids', mid, 'active');
    viz.var('mid', ids[mid]);
    viz.caption('Middle index ' + mid + ' holds ' + ids[mid] + '.');
    if (ids[mid] === target) {
      viz.mark('ids', mid, 'found');
      viz.caption('Found the book at index ' + mid + '.');
      return mid;
    }
    if (ids[mid] < target) {
      viz.marks('ids', lo, mid + 1, 'discarded');
      viz.caption(ids[mid] + ' is too small. Discard the left side.');
      lo = mid + 1;
    } else {
      viz.marks('ids', mid, hi + 1, 'discarded');
      viz.caption(ids[mid] + ' is too large. Discard the right side.');
      hi = mid - 1;
    }
  }
  viz.caption('That book is not on the shelf.');
  return -1;
}`,
};

const pricesText = `A market lists item prices in an array. A shopper has a budget. Find two different indexes whose prices add up to the budget. Return those indexes from left to right, or [-1, -1] when no pair works.`;

const pricesVisual = { nums: [1, 2, 3, 4, 5, 6, 20], budget: 26 };

const pricesTests: TestCase[] = [
  { name: 'pair at the end', input: pricesVisual, expected: [5, 6] },
  { name: 'early pair', input: { nums: [8, 1, 4], budget: 9 }, expected: [0, 1] },
  { name: 'no pair', input: { nums: [1, 2, 4], budget: 10 }, expected: [-1, -1] },
  { name: 'inner pair', input: { nums: [3, 5, 2, 8], budget: 7 }, expected: [1, 2] },
];

const brute: DemoSpec = {
  problemId: 'demo:prices',
  title: 'Pair of prices',
  text: pricesText,
  approachId: 'brute-force',
  approachLabel: 'Brute force',
  summary: 'Try every pair of indexes until the prices add up to the budget.',
  time: 'O(n^2)',
  space: 'O(1)',
  hook: 'CHECK EVERY PAIR',
  visualizeInput: pricesVisual,
  tests: pricesTests,
  code: `function solve(input, viz) {
  var nums = input.nums;
  var budget = input.budget;
  viz.array('prices', nums);
  viz.var('budget', budget);
  viz.caption('Check every pair of different indexes.');
  for (var i = 0; i < nums.length; i++) {
    for (var j = i + 1; j < nums.length; j++) {
      var sum = nums[i] + nums[j];
      viz.pointer('prices', 'i', i);
      viz.pointer('prices', 'j', j);
      viz.compare('prices', i, j);
      viz.var('sum', sum);
      viz.caption(nums[i] + ' + ' + nums[j] + ' = ' + sum + '.');
      if (sum === budget) {
        viz.mark('prices', i, 'found');
        viz.mark('prices', j, 'found');
        viz.caption('This pair matches the budget.');
        return [i, j];
      }
    }
  }
  viz.caption('No pair matches the budget.');
  return [-1, -1];
}`,
};

const hashed: DemoSpec = {
  problemId: 'demo:prices',
  title: 'Pair of prices',
  text: pricesText,
  approachId: 'hash-map',
  approachLabel: 'Hash map',
  summary: 'Remember each price and the index where it appeared, then look for the complement.',
  time: 'O(n)',
  space: 'O(n)',
  hook: 'REMEMBER THE COMPLEMENT',
  visualizeInput: pricesVisual,
  tests: pricesTests,
  code: `function solve(input, viz) {
  var nums = input.nums;
  var budget = input.budget;
  var seen = new Map();
  viz.array('prices', nums);
  viz.hash('seen');
  viz.var('budget', budget);
  viz.caption('Remember each price and the index where it appeared.');
  for (var i = 0; i < nums.length; i++) {
    var need = budget - nums[i];
    viz.pointer('prices', 'i', i);
    viz.var('need', need);
    viz.lookup('seen', String(need));
    viz.caption('At index ' + i + ', look for ' + need + '.');
    if (seen.has(need)) {
      var j = seen.get(need);
      viz.mark('prices', j, 'found');
      viz.mark('prices', i, 'found');
      viz.caption('Prices at ' + j + ' and ' + i + ' add up to the budget.');
      return [j, i];
    }
    seen.set(nums[i], i);
    viz.put('seen', String(nums[i]), String(i));
    viz.caption('Remember price ' + nums[i] + ' at index ' + i + '.');
  }
  viz.caption('No pair adds up to the budget.');
  return [-1, -1];
}`,
};

const maze: DemoSpec = {
  problemId: 'demo:maze',
  title: 'Lantern maze',
  text: `A maze is a grid of characters. S is the start, G is the gate, # is a wall, and . is an open floor. Moving up, down, left, or right, return the fewest steps from S to G. Return -1 when the gate cannot be reached.`,
  approachId: 'bfs-dfs',
  approachLabel: 'Breadth-first search',
  summary: 'Spread one step at a time from the start so the first time the gate is reached is the shortest path.',
  time: 'O(rows * cols)',
  space: 'O(rows * cols)',
  hook: 'SPREAD TO THE GATE',
  visualizeInput: { grid: ['S....#', '.#....', '.#.#.#', '...#.G'] },
  tests: [
    { name: 'open maze', input: { grid: ['S....#', '.#....', '.#.#.#', '...#.G'] }, expected: 8 },
    { name: 'already there', input: { grid: ['G'] }, expected: 0 },
    { name: 'walled off', input: { grid: ['S#', '#G'] }, expected: -1 },
    { name: 'one step', input: { grid: ['SG'] }, expected: 1 },
  ],
  code: `function solve(input, viz) {
  var grid = input.grid;
  var rows = grid.length;
  var cols = grid[0].length;
  viz.grid('maze', grid);
  viz.queue('frontier');
  var sr = 0, sc = 0, gr = 0, gc = 0;
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      if (grid[r][c] === 'S') { sr = r; sc = c; }
      if (grid[r][c] === 'G') { gr = r; gc = c; }
    }
  }
  var q = [[sr, sc, 0]];
  var seen = {};
  seen[sr + ',' + sc] = true;
  viz.enqueue('frontier', sr + ',' + sc);
  viz.paint('maze', sr, sc, 'current');
  viz.caption('Start at S and spread one step at a time.');
  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (q.length) {
    var cur = q.shift();
    var cr = cur[0], cc = cur[1], dist = cur[2];
    viz.dequeue('frontier');
    viz.paint('maze', cr, cc, 'current');
    viz.var('steps', dist);
    for (var k = 0; k < dirs.length; k++) {
      var nr = cr + dirs[k][0];
      var nc = cc + dirs[k][1];
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      if (grid[nr][nc] === '#') continue;
      var key = nr + ',' + nc;
      if (seen[key]) continue;
      seen[key] = true;
      q.push([nr, nc, dist + 1]);
      viz.enqueue('frontier', key);
      viz.paint('maze', nr, nc, 'frontier');
    }
    viz.caption('Visit row ' + cr + ', col ' + cc + ' after ' + dist + ' steps.');
    if (cr === gr && cc === gc) {
      viz.paint('maze', cr, cc, 'path');
      viz.caption('The gate is ' + dist + ' steps away.');
      return dist;
    }
    if (!(cr === sr && cc === sc)) viz.paint('maze', cr, cc, 'visited');
  }
  viz.caption('The gate cannot be reached.');
  return -1;
}`,
};

const hops: DemoSpec = {
  problemId: 'demo:hops',
  title: 'Frog hops',
  text: `A frog sits in front of a line of stones. From any position it may hop onto the next stone or skip one stone. Given the number of stones, return how many different hop sequences land exactly on the last stone.`,
  approachId: 'dp',
  approachLabel: 'Dynamic programming',
  summary: 'Each stone is reached from one stone back or two stones back, so the ways add.',
  time: 'O(n)',
  space: 'O(n)',
  hook: 'ADD THE SMALLER HOPS',
  visualizeInput: { stones: 6 },
  tests: [
    { name: 'one stone', input: { stones: 1 }, expected: 1 },
    { name: 'two stones', input: { stones: 2 }, expected: 2 },
    { name: 'three stones', input: { stones: 3 }, expected: 3 },
    { name: 'six stones', input: { stones: 6 }, expected: 13 },
  ],
  code: `function solve(input, viz) {
  var n = input.stones;
  var dp = [1];
  viz.table('ways', 1, n + 1);
  viz.cell('ways', 0, 0, '1', 'write');
  viz.var('stones', n);
  viz.caption('Before any hop there is 1 empty sequence.');
  for (var i = 1; i <= n; i++) {
    var one = dp[i - 1];
    var two = i >= 2 ? dp[i - 2] : 0;
    dp[i] = one + two;
    viz.cell('ways', 0, i - 1, String(one), 'active');
    if (i >= 2) viz.cell('ways', 0, i - 2, String(two), 'compare');
    viz.cell('ways', 0, i, String(dp[i]), 'write');
    viz.var('stone', i);
    viz.caption('Stone ' + i + ' can be reached in ' + dp[i] + ' ways.');
  }
  viz.cell('ways', 0, n, String(dp[n]), 'found');
  viz.caption('The last stone has ' + dp[n] + ' hop sequences.');
  return dp[n];
}`,
};

export const DEMOS: DemoSpec[] = [shelf, brute, hashed, maze, hops];

let materialized: CachedGeneration[] | null = null;

export function demoEntries(): CachedGeneration[] {
  if (materialized) return materialized;
  materialized = DEMOS.map((demo) => {
    const run = executeSolution(demo.code, demo.tests, { visualizeInput: demo.visualizeInput });
    if (run.compileError || !run.trace || run.results.some((result) => !result.passed)) {
      const reason = run.compileError ?? run.results.find((result) => !result.passed)?.error ?? 'no trace';
      throw new Error(`Demo ${demo.problemId} (${demo.approachId}) failed: ${reason}`);
    }
    const identity = identifyProblem(demo.text);
    return {
      id: `seed:${demo.problemId}:${demo.approachId}`,
      problemId: demo.problemId,
      aliases: identityKeys(identity),
      problemTitle: demo.title,
      problemText: demo.text,
      approachId: demo.approachId,
      approachLabel: demo.approachLabel,
      summary: demo.summary,
      time: demo.time,
      space: demo.space,
      hook: demo.hook,
      code: demo.code,
      visualizeInput: demo.visualizeInput,
      tests: run.results,
      trace: run.trace,
      provider: 'reference',
      model: 'clockstep-demo',
      steps: run.trace.frames.length,
      firstTry: true,
      retries: 0,
      latencyMs: 0,
      createdAt: 0,
      score: scoreOf(run.trace.frames.length, run.results),
    };
  });
  return materialized;
}

export async function seedDemos(cache: { list(): Promise<CachedGeneration[]>; put(entry: CachedGeneration): Promise<void> }) {
  const existing = await cache.list();
  for (const entry of demoEntries()) {
    const present = existing.some((item) => item.id === entry.id);
    if (!present) await cache.put(entry);
  }
}
