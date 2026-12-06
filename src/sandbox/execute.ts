import { cloneJson } from '../core/equal.js';
import { validateTrace } from '../core/validate.js';
import type { Trace } from '../core/types.js';
import { MAX_CODE_CHARS, STEP_CAP, TIME_LIMIT_MS } from '../core/types.js';
import { createRecorder, type VizApi } from './api.js';
import { sameAnswer, SANDBOX_HELPERS } from './structures.js';

export interface TestCase {
  name: string;
  input: unknown;
  expected: unknown;
}

export interface CaseResult {
  name: string;
  input: unknown;
  expected: unknown;
  passed: boolean;
  actual?: unknown;
  error?: string;
  steps: number;
}

export interface ExecuteResult {
  results: CaseResult[];
  trace: Trace | null;
  compileError?: string;
}

export interface ExecuteOptions {
  visualizeInput?: unknown;
  stepCap?: number;
  timeLimitMs?: number;
}

type Solve = (input: unknown, viz: VizApi) => unknown;

function compile(code: string): Solve {
  if (code.length > MAX_CODE_CHARS) throw new Error('Solution code is too long.');
  const wrapped = new Function(
    `"use strict";\n${SANDBOX_HELPERS}\n${code}\nif (typeof solve !== "function") throw new Error("Define function solve(input, viz).");\nreturn solve;`,
  ) as () => Solve;
  return wrapped();
}

function runOnce(solve: Solve, input: unknown, stepCap: number, timeLimitMs: number): { actual: unknown; events: ReturnType<typeof createRecorder>['events'] } {
  const recorder = createRecorder({ stepCap, started: Date.now(), timeLimitMs });
  const returned = solve(input, recorder.viz);
  const cloned = cloneJson(returned);
  if (!cloned.ok) throw new Error(cloned.error);
  return { actual: cloned.value, events: recorder.events };
}

export function executeSolution(code: string, tests: TestCase[], options: ExecuteOptions = {}): ExecuteResult {
  const stepCap = options.stepCap ?? STEP_CAP;
  const timeLimitMs = options.timeLimitMs ?? TIME_LIMIT_MS;
  let solve: Solve;
  try {
    solve = compile(code);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      compileError: message,
      trace: null,
      results: tests.map((test) => ({
        name: test.name,
        input: test.input,
        expected: test.expected,
        passed: false,
        error: message,
        steps: 0,
      })),
    };
  }

  const results: CaseResult[] = tests.map((test) => {
    try {
      const run = runOnce(solve, test.input, stepCap, timeLimitMs);
      const passed = sameAnswer(run.actual, test.expected);
      return {
        name: test.name,
        input: test.input,
        expected: test.expected,
        passed,
        actual: run.actual,
        steps: run.events.length,
        ...(passed ? {} : { error: `Expected ${JSON.stringify(test.expected)} but got ${JSON.stringify(run.actual)}.` }),
      };
    } catch (error) {
      return {
        name: test.name,
        input: test.input,
        expected: test.expected,
        passed: false,
        error: error instanceof Error ? error.message : String(error),
        steps: 0,
      };
    }
  });

  let trace: Trace | null = null;
  if (options.visualizeInput !== undefined) {
    try {
      const run = runOnce(solve, options.visualizeInput, stepCap, timeLimitMs);
      trace = validateTrace(run.events);
    } catch (error) {
      return {
        results,
        trace: null,
        compileError: error instanceof Error ? error.message : String(error),
      };
    }
  }
  return { results, trace };
}

export function formatFailure(result: ExecuteResult): string {
  if (result.compileError && result.results.every((item) => !item.passed)) {
    const cases = result.results
      .filter((item) => !item.passed)
      .map((item) => `${item.name}: ${item.error ?? 'failed'}`)
      .join('\n');
    return `${result.compileError}\n${cases}`.trim();
  }
  return result.results
    .filter((item) => !item.passed)
    .map((item) => `${item.name}: ${item.error ?? 'failed'}`)
    .join('\n');
}
