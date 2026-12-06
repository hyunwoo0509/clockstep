import { executeSolution, type TestCase } from './execute.js';

interface RequestMessage {
  code: string;
  tests: TestCase[];
  visualizeInput?: unknown;
  stepCap?: number;
  timeLimitMs?: number;
}

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<RequestMessage>) => void) | null;
  postMessage: (data: unknown) => void;
};

function lockDown() {
  const blocked = () => {
    throw new Error('Network and page access are disabled in the sandbox.');
  };
  const global = self as unknown as Record<string, unknown>;
  for (const key of ['fetch', 'WebSocket', 'XMLHttpRequest', 'importScripts']) {
    try {
      global[key] = blocked;
    } catch {
      /* Some hosts expose these as read-only. The worker still has no DOM. */
    }
  }
}

lockDown();

scope.onmessage = (event: MessageEvent<RequestMessage>) => {
  const message = event.data;
  try {
    const result = executeSolution(message.code, message.tests, {
      visualizeInput: message.visualizeInput,
      stepCap: message.stepCap,
      timeLimitMs: message.timeLimitMs,
    });
    scope.postMessage({ ok: true, result });
  } catch (error) {
    scope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
