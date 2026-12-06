import { describe, expect, it } from 'vitest';
import { demoEntries, DEMOS } from './catalog.js';
import { executeSolution } from '../sandbox/execute.js';

function binarySearch(ids: number[], target: number): number {
  let lo = 0;
  let hi = ids.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ids[mid] === target) return mid;
    if (ids[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

function twoSum(nums: number[], budget: number): [number, number] {
  const seen = new Map<number, number>();
  for (let i = 0; i < nums.length; i++) {
    const need = budget - nums[i];
    if (seen.has(need)) return [seen.get(need) as number, i];
    seen.set(nums[i], i);
  }
  return [-1, -1];
}

function hops(stones: number): number {
  const dp = [1];
  for (let i = 1; i <= stones; i++) dp[i] = dp[i - 1] + (i >= 2 ? dp[i - 2] : 0);
  return dp[stones];
}

function bfs(grid: string[]): number {
  const rows = grid.length;
  const cols = grid[0].length;
  let sr = 0;
  let sc = 0;
  let gr = 0;
  let gc = 0;
  let foundStart = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 'S') {
        sr = r;
        sc = c;
        foundStart = true;
      }
      if (grid[r][c] === 'G') {
        gr = r;
        gc = c;
      }
    }
  }
  if (!foundStart && grid[0][0] === 'G') return 0;
  const queue = [[sr, sc, 0]];
  const seen = new Set([`${sr},${sc}`]);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length) {
    const [r, c, dist] = queue.shift() as number[];
    if (r === gr && c === gc) return dist;
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || grid[nr][nc] === '#') continue;
      const key = `${nr},${nc}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push([nr, nc, dist + 1]);
    }
  }
  return -1;
}

describe('checked-in demos', () => {
  it('pass their tests and produce traces', () => {
    const entries = demoEntries();
    expect(entries).toHaveLength(DEMOS.length);
    for (const entry of entries) {
      expect(entry.trace.frames.length).toBeGreaterThanOrEqual(3);
      expect(entry.tests.every((test) => test.passed)).toBe(true);
      expect(entry.provider).toBe('reference');
    }
  });

  it('matches independent reference algorithms', () => {
    const byApproach = Object.fromEntries(DEMOS.map((demo) => [demo.approachId + demo.problemId, demo]));
    const shelf = byApproach['binary-searchdemo:shelf'];
    for (const test of shelf.tests) {
      const input = test.input as { ids: number[]; target: number };
      expect(test.expected).toBe(binarySearch(input.ids, input.target));
    }
    const prices = byApproach['hash-mapdemo:prices'];
    for (const test of prices.tests) {
      const input = test.input as { nums: number[]; budget: number };
      expect(test.expected).toEqual(twoSum(input.nums, input.budget));
    }
    const brute = executeSolution(byApproach['brute-forcedemo:prices'].code, prices.tests);
    const hashed = executeSolution(prices.code, prices.tests);
    expect(brute.results.map((result) => result.actual)).toEqual(hashed.results.map((result) => result.actual));
    const frog = byApproach['dpdemo:hops'];
    for (const test of frog.tests) {
      const input = test.input as { stones: number };
      expect(test.expected).toBe(hops(input.stones));
    }
    const maze = byApproach['bfs-dfsdemo:maze'];
    for (const test of maze.tests) {
      const input = test.input as { grid: string[] };
      expect(test.expected).toBe(bfs(input.grid));
    }
  });
});
