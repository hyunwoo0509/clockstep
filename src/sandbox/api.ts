import type { GraphEdgeInput, GraphNodeInput, VizEvent } from '../core/types.js';
import { STEP_CAP, TIME_LIMIT_MS } from '../core/types.js';

export interface RecorderLimits {
  stepCap: number;
  started: number;
  timeLimitMs: number;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value == null) return '';
  try {
    const json = JSON.stringify(value);
    return typeof json === 'string' ? json : '';
  } catch {
    return String(value);
  }
}

function numbers(values: unknown): number[] {
  if (!Array.isArray(values)) throw new Error('viz.array expects an array of numbers.');
  return values.map((value, index) => {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) throw new Error(`Array value at ${index} is not a finite number.`);
    return numeric;
  });
}

function strings(rows: unknown): string[] {
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'string')) {
    throw new Error('viz.grid expects an array of strings, one row each.');
  }
  return rows;
}

/**
 * The instrumentation surface generated solutions call.
 * Every method appends a plain event and returns undefined. It does not read or
 * store values for the algorithm. `caption` is what commits a visible frame.
 */
export function createRecorder(limits: RecorderLimits = {
  stepCap: STEP_CAP,
  started: Date.now(),
  timeLimitMs: TIME_LIMIT_MS,
}) {
  const events: VizEvent[] = [];
  const bump = () => {
    if (events.length >= limits.stepCap) {
      throw new Error(`Step cap of ${limits.stepCap} reached. Simplify the visualization.`);
    }
    if (Date.now() - limits.started > limits.timeLimitMs) {
      throw new Error('Time limit reached inside the sandbox.');
    }
  };
  const push = (event: VizEvent) => {
    bump();
    events.push(event);
  };

  const viz = {
    caption(value: unknown) {
      push({ op: 'caption', text: text(value) });
    },
    var(name: unknown, value: unknown) {
      push({ op: 'var', name: text(name), value: text(value) });
    },
    array(name: unknown, values: unknown) {
      push({ op: 'array', name: text(name), values: numbers(values) });
    },
    compare(name: unknown, i: number, j: number) {
      push({ op: 'compare', name: text(name), i, j });
    },
    swap(name: unknown, i: number, j: number) {
      push({ op: 'swap', name: text(name), i, j });
    },
    write(name: unknown, i: number, value: number) {
      push({ op: 'write', name: text(name), i, value });
    },
    pointer(name: unknown, label: unknown, index: number | null) {
      push({ op: 'pointer', name: text(name), label: text(label), index });
    },
    mark(name: unknown, index: number, role: unknown) {
      push({ op: 'mark', name: text(name), index, role: text(role) });
    },
    marks(name: unknown, lo: number, hi: number, role: unknown) {
      push({ op: 'marks', name: text(name), lo, hi, role: text(role) });
    },
    hash(name: unknown) {
      push({ op: 'hash', name: text(name) });
    },
    group(name: unknown) {
      push({ op: 'group', name: text(name) });
    },
    put(name: unknown, key: unknown, value: unknown) {
      push({ op: 'put', name: text(name), key: text(key), value: text(value) });
      return undefined;
    },
    lookup(name: unknown, key: unknown) {
      push({ op: 'lookup', name: text(name), key: text(key) });
      return undefined;
    },
    drop(name: unknown, key: unknown) {
      push({ op: 'drop', name: text(name), key: text(key) });
      return undefined;
    },
    stack(name: unknown) {
      push({ op: 'stack', name: text(name) });
    },
    queue(name: unknown) {
      push({ op: 'queue', name: text(name) });
    },
    push(name: unknown, value: unknown) {
      push({ op: 'push', name: text(name), value: text(value) });
    },
    pop(name: unknown) {
      push({ op: 'pop', name: text(name) });
      return undefined;
    },
    enqueue(name: unknown, value: unknown) {
      push({ op: 'enqueue', name: text(name), value: text(value) });
    },
    dequeue(name: unknown) {
      push({ op: 'dequeue', name: text(name) });
      return undefined;
    },
    grid(name: unknown, rows: unknown) {
      push({ op: 'grid', name: text(name), rows: strings(rows) });
    },
    paint(name: unknown, r: number, c: number, mark: unknown) {
      push({ op: 'paint', name: text(name), r, c, mark: text(mark) });
    },
    graph(name: unknown, nodes: GraphNodeInput[], edges: GraphEdgeInput[]) {
      push({
        op: 'graph',
        name: text(name),
        nodes: Array.isArray(nodes) ? nodes.map((node) => ({ ...node })) : [],
        edges: Array.isArray(edges) ? edges.map((edge) => ({ ...edge })) : [],
      });
    },
    visit(name: unknown, id: unknown, mark: unknown, label?: unknown) {
      push({
        op: 'visit',
        name: text(name),
        id: text(id),
        mark: text(mark),
        ...(label === undefined ? {} : { label: text(label) }),
      });
    },
    link(name: unknown, from: unknown, to: unknown, mark: unknown) {
      push({ op: 'link', name: text(name), from: text(from), to: text(to), mark: text(mark) });
    },
    table(name: unknown, rows: number, cols: number) {
      push({ op: 'table', name: text(name), rows, cols });
    },
    cell(name: unknown, r: number, c: number, value: unknown, role?: unknown) {
      push({
        op: 'cell',
        name: text(name),
        r,
        c,
        value: text(value),
        ...(role === undefined ? {} : { role: text(role) }),
      });
    },
  };

  return { events, viz };
}

export type VizApi = ReturnType<typeof createRecorder>['viz'];
