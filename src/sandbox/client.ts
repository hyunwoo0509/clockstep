import { executeSolution, type ExecuteOptions, type ExecuteResult, type TestCase } from './execute.js';

/**
 * Browser entry: run inside a worker so a tight loop can be killed.
 * Tests and the demo seeder call `executeSolution` directly.
 */
export function runSandboxed(code: string, tests: TestCase[], options: ExecuteOptions = {}): Promise<ExecuteResult> {
  if (typeof Worker === 'undefined') return Promise.resolve(executeSolution(code, tests, options));
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(executeSolution(code, tests, options));
      return;
    }
    const budget = (options.timeLimitMs ?? 2500) * (tests.length + 2) + 800;
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('Sandbox timed out and was stopped.'));
    }, budget);
    worker.onmessage = (event: MessageEvent<{ ok: boolean; result?: ExecuteResult; error?: string }>) => {
      clearTimeout(timer);
      worker.terminate();
      if (event.data.ok && event.data.result) resolve(event.data.result);
      else reject(new Error(event.data.error ?? 'Sandbox failed.'));
    };
    worker.onerror = (event) => {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error(event.message || 'Sandbox failed to start.'));
    };
    worker.postMessage({
      code,
      tests,
      visualizeInput: options.visualizeInput,
      stepCap: options.stepCap,
      timeLimitMs: options.timeLimitMs,
    });
  });
}
