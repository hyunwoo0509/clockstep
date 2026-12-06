import { betterCue, blip, fanfare, pair, pitchFor } from './cues.js';
import type {
  ArrayView,
  Board,
  CollectionView,
  Cue,
  Frame,
  GraphView,
  GridView,
  TableView,
  VarView,
  VizEvent,
} from './types.js';
import { ROLES, TRANSIENT_ROLES } from './types.js';

const ROLE_SET = new Set<string>(ROLES);

function roleOf(role: string): string {
  return ROLE_SET.has(role) ? role : 'active';
}

interface DraftArray {
  name: string;
  values: number[];
  roles: string[];
  pointers: Map<string, number>;
}

interface DraftCollection {
  name: string;
  kind: CollectionView['kind'];
  pairs: { k: string; v: string; hot: boolean }[];
  flash: string | null;
}

interface Draft {
  arrays: Map<string, DraftArray>;
  collections: Map<string, DraftCollection>;
  grids: Map<string, GridView>;
  graphs: Map<string, GraphView>;
  tables: Map<string, TableView>;
  variables: Map<string, string>;
  min: number;
  max: number;
}

function draft(): Draft {
  return {
    arrays: new Map(),
    collections: new Map(),
    grids: new Map(),
    graphs: new Map(),
    tables: new Map(),
    variables: new Map(),
    min: 0,
    max: 1,
  };
}

function widen(state: Draft, value: number) {
  if (Number.isFinite(value)) {
    state.min = Math.min(state.min, value);
    state.max = Math.max(state.max, value);
  }
}

function arrayOf(state: Draft, name: string): DraftArray {
  const found = state.arrays.get(name);
  if (!found) throw new Error(`Array "${name}" does not exist. Call viz.array first.`);
  return found;
}

function collectionOf(state: Draft, name: string): DraftCollection {
  const found = state.collections.get(name);
  if (!found) throw new Error(`Collection "${name}" does not exist. Create it before using it.`);
  return found;
}

function gridOf(state: Draft, name: string): GridView {
  const found = state.grids.get(name);
  if (!found) throw new Error(`Grid "${name}" does not exist. Call viz.grid first.`);
  return found;
}

function tableOf(state: Draft, name: string): TableView {
  const found = state.tables.get(name);
  if (!found) throw new Error(`Table "${name}" does not exist. Call viz.table first.`);
  return found;
}

function graphOf(state: Draft, name: string): GraphView {
  const found = state.graphs.get(name);
  if (found) return found;
  const created: GraphView = { name, nodes: [], edges: [] };
  state.graphs.set(name, created);
  console.warn(`Clockstep viz: created missing graph "${name}".`);
  return created;
}

function ensureNode(graph: GraphView, id: string, label?: string) {
  const found = graph.nodes.find((node) => node.id === id);
  if (found) return found;
  const pos = circle(graph.nodes.length, Math.max(1, graph.nodes.length + 1));
  const node = { id, x: pos.x, y: pos.y, mark: 'idle', label: label ?? id };
  graph.nodes.push(node);
  console.warn(`Clockstep viz: created missing node "${id}" on "${graph.name}".`);
  return node;
}

function checkIndex(values: number[], index: number, what: string) {
  if (!Number.isInteger(index) || index < 0 || index >= values.length) {
    throw new Error(`${what} index ${index} is outside 0..${values.length - 1}.`);
  }
}

function circle(index: number, count: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index / Math.max(1, count)) * Math.PI * 2;
  return { x: 0.5 + Math.cos(angle) * 0.36, y: 0.5 + Math.sin(angle) * 0.36 };
}

function cueFor(state: Draft, event: VizEvent): Cue | null {
  if (event.op === 'compare') {
    const array = state.arrays.get(event.name);
    if (!array) return null;
    return pair(array.values[event.i] ?? 0, array.values[event.j] ?? 0, state.min, state.max, 3);
  }
  if (event.op === 'swap') {
    const array = state.arrays.get(event.name);
    if (!array) return null;
    return pair(array.values[event.i] ?? 0, array.values[event.j] ?? 0, state.min, state.max, 4);
  }
  if (event.op === 'write') return blip(pitchFor(event.value, state.min, state.max), 'triangle', 3, 0.18);
  if (event.op === 'mark' && (event.role === 'found' || event.role === 'path')) return fanfare();
  if (event.op === 'lookup' || event.op === 'put') return blip(640, 'square', 2, 0.1);
  if (event.op === 'push' || event.op === 'enqueue') return blip(520, 'triangle', 2, 0.12);
  if (event.op === 'pop' || event.op === 'dequeue') return blip(392, 'square', 2, 0.12);
  if (event.op === 'paint' && (event.mark === 'current' || event.mark === 'path')) {
    return event.mark === 'path' ? fanfare() : blip(pitchFor(event.r * 10 + event.c, 0, 80), 'square', 3, 0.14);
  }
  if (event.op === 'cell' && event.role === 'found') return fanfare();
  if (event.op === 'cell') return blip(pitchFor(Number(event.value) || 0, state.min, state.max), 'triangle', 2, 0.12);
  if (event.op === 'visit' && event.mark === 'current') return blip(494, 'square', 3, 0.14);
  return null;
}

function apply(state: Draft, event: VizEvent) {
  switch (event.op) {
    case 'caption':
      return;
    case 'var':
      state.variables.set(event.name, event.value);
      return;
    case 'array': {
      for (const value of event.values) widen(state, value);
      state.arrays.set(event.name, {
        name: event.name,
        values: event.values.slice(),
        roles: event.values.map(() => 'idle'),
        pointers: new Map(),
      });
      return;
    }
    case 'compare': {
      const array = arrayOf(state, event.name);
      checkIndex(array.values, event.i, 'compare');
      checkIndex(array.values, event.j, 'compare');
      if (event.i === event.j) throw new Error('compare needs two different indexes.');
      for (let i = 0; i < array.roles.length; i++) if (array.roles[i] === 'compare') array.roles[i] = 'idle';
      array.roles[event.i] = 'compare';
      array.roles[event.j] = 'compare';
      return;
    }
    case 'swap': {
      const array = arrayOf(state, event.name);
      checkIndex(array.values, event.i, 'swap');
      checkIndex(array.values, event.j, 'swap');
      if (event.i === event.j) throw new Error('swap needs two different indexes.');
      const value = array.values[event.i];
      array.values[event.i] = array.values[event.j];
      array.values[event.j] = value;
      array.roles[event.i] = 'swap';
      array.roles[event.j] = 'swap';
      return;
    }
    case 'write': {
      const array = arrayOf(state, event.name);
      checkIndex(array.values, event.i, 'write');
      array.values[event.i] = event.value;
      widen(state, event.value);
      array.roles[event.i] = 'write';
      return;
    }
    case 'pointer': {
      const array = arrayOf(state, event.name);
      if (event.index === null) array.pointers.delete(event.label);
      else {
        checkIndex(array.values, event.index, 'pointer');
        array.pointers.set(event.label, event.index);
      }
      return;
    }
    case 'mark': {
      const array = arrayOf(state, event.name);
      checkIndex(array.values, event.index, 'mark');
      array.roles[event.index] = roleOf(event.role);
      return;
    }
    case 'marks': {
      const array = arrayOf(state, event.name);
      if (event.lo < 0 || event.hi > array.values.length || event.lo > event.hi) {
        throw new Error(`Bad range ${event.lo}..${event.hi} on "${event.name}".`);
      }
      for (let i = event.lo; i < event.hi; i++) array.roles[i] = roleOf(event.role);
      return;
    }
    case 'hash':
    case 'group':
      state.collections.set(event.name, {
        name: event.name,
        kind: event.op === 'hash' ? 'map' : 'set',
        pairs: [],
        flash: null,
      });
      return;
    case 'stack':
    case 'queue':
      state.collections.set(event.name, { name: event.name, kind: event.op, pairs: [], flash: null });
      return;
    case 'put': {
      const collection = collectionOf(state, event.name);
      for (const pair of collection.pairs) pair.hot = false;
      const existing = collection.pairs.find((pair) => pair.k === event.key);
      if (existing) {
        existing.v = event.value;
        existing.hot = true;
      } else collection.pairs.push({ k: event.key, v: event.value, hot: true });
      return;
    }
    case 'lookup': {
      const collection = collectionOf(state, event.name);
      for (const pair of collection.pairs) pair.hot = pair.k === event.key;
      return;
    }
    case 'drop': {
      const collection = collectionOf(state, event.name);
      collection.pairs = collection.pairs.filter((pair) => pair.k !== event.key);
      return;
    }
    case 'push':
    case 'enqueue': {
      const collection = collectionOf(state, event.name);
      for (const pair of collection.pairs) pair.hot = false;
      collection.pairs.push({ k: String(collection.pairs.length), v: event.value, hot: true });
      return;
    }
    case 'pop':
    case 'dequeue': {
      const collection = collectionOf(state, event.name);
      const pair = event.op === 'pop' ? collection.pairs.pop() : collection.pairs.shift();
      collection.flash = pair?.v ?? 'empty';
      return;
    }
    case 'grid': {
      const rows = event.rows;
      if (rows.length === 0) throw new Error('Grid needs at least one row.');
      const cols = Math.max(...rows.map((row) => row.length));
      const cells = [];
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < cols; c++) cells.push({ text: rows[r][c] ?? '.', mark: 'idle' });
      }
      state.grids.set(event.name, { name: event.name, cols, rows: rows.length, cells });
      return;
    }
    case 'paint': {
      const grid = gridOf(state, event.name);
      if (event.r < 0 || event.c < 0 || event.r >= grid.rows || event.c >= grid.cols) {
        throw new Error(`Cell ${event.r},${event.c} is outside "${event.name}".`);
      }
      grid.cells[event.r * grid.cols + event.c].mark = roleOf(event.mark);
      return;
    }
    case 'graph': {
      const nodes = event.nodes.map((node, index) => {
        const pos = circle(index, event.nodes.length);
        return {
          id: node.id,
          x: typeof node.x === 'number' ? node.x : pos.x,
          y: typeof node.y === 'number' ? node.y : pos.y,
          mark: 'idle',
          label: node.label ?? node.id,
        };
      });
      const edges = event.edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        weight: edge.weight === undefined ? '' : String(edge.weight),
        mark: 'idle',
      }));
      state.graphs.set(event.name, { name: event.name, nodes, edges });
      return;
    }
    case 'visit': {
      const graph = graphOf(state, event.name);
      const node = ensureNode(graph, event.id, event.label);
      node.mark = roleOf(event.mark);
      if (event.label) node.label = event.label;
      return;
    }
    case 'link': {
      const graph = graphOf(state, event.name);
      ensureNode(graph, event.from);
      ensureNode(graph, event.to);
      let edge = graph.edges.find(
        (item) =>
          (item.from === event.from && item.to === event.to) ||
          (item.from === event.to && item.to === event.from),
      );
      if (!edge) {
        edge = { from: event.from, to: event.to, weight: '', mark: 'idle' };
        graph.edges.push(edge);
        console.warn(`Clockstep viz: created missing edge ${event.from}-${event.to} on "${graph.name}".`);
      }
      edge.mark = event.mark;
      return;
    }
    case 'table': {
      if (event.rows < 1 || event.cols < 1 || event.rows > 12 || event.cols > 16) {
        throw new Error('Tables must be between 1x1 and 12x16.');
      }
      const cells = Array.from({ length: event.rows * event.cols }, () => ({ value: '', role: 'idle' }));
      state.tables.set(event.name, { name: event.name, rows: event.rows, cols: event.cols, cells });
      return;
    }
    case 'cell': {
      const table = tableOf(state, event.name);
      if (event.r < 0 || event.c < 0 || event.r >= table.rows || event.c >= table.cols) {
        throw new Error(`Table cell ${event.r},${event.c} is outside "${event.name}".`);
      }
      const cell = table.cells[event.r * table.cols + event.c];
      cell.value = event.value;
      cell.role = roleOf(event.role ?? 'write');
      const numeric = Number(event.value);
      if (Number.isFinite(numeric)) widen(state, numeric);
      return;
    }
    default:
      assertNever(event);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unknown event ${(value as { op?: string }).op ?? 'event'}.`);
}

function snapshot(state: Draft, caption: string, cue: Cue | null): Frame {
  const arrays: ArrayView[] = [...state.arrays.values()].map((array) => ({
    name: array.name,
    values: array.values.slice(),
    roles: array.roles.slice(),
    pointers: [...array.pointers.entries()]
      .map(([label, index]) => ({ label, index }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  }));
  const collections: CollectionView[] = [...state.collections.values()].map((collection) => ({
    name: collection.name,
    kind: collection.kind,
    pairs: collection.pairs.map((pair) => ({ ...pair })),
    flash: collection.flash,
  }));
  const variables: VarView[] = [...state.variables.entries()].map(([name, value]) => ({ name, value }));
  const board: Board = {
    arrays,
    collections,
    grids: [...state.grids.values()].map((grid) => ({ ...grid, cells: grid.cells.map((cell) => ({ ...cell })) })),
    graphs: [...state.graphs.values()].map((graph) => ({
      ...graph,
      nodes: graph.nodes.map((node) => ({ ...node })),
      edges: graph.edges.map((edge) => ({ ...edge })),
    })),
    tables: [...state.tables.values()].map((table) => ({
      ...table,
      cells: table.cells.map((cell) => ({ ...cell })),
    })),
    variables,
  };
  return { caption, cue, board };
}

function clearTransient(state: Draft) {
  for (const array of state.arrays.values()) {
    for (let i = 0; i < array.roles.length; i++) {
      if (TRANSIENT_ROLES.has(array.roles[i])) array.roles[i] = 'idle';
    }
  }
  for (const collection of state.collections.values()) {
    collection.flash = null;
    for (const pair of collection.pairs) pair.hot = false;
  }
  for (const grid of state.grids.values()) {
    for (const cell of grid.cells) if (TRANSIENT_ROLES.has(cell.mark)) cell.mark = 'idle';
  }
  for (const table of state.tables.values()) {
    for (const cell of table.cells) if (TRANSIENT_ROLES.has(cell.role)) cell.role = 'idle';
  }
  for (const graph of state.graphs.values()) {
    for (const edge of graph.edges) if (edge.mark === 'consider') edge.mark = 'idle';
  }
}

export function emptyBoard(): Board {
  return { arrays: [], collections: [], grids: [], graphs: [], tables: [], variables: [] };
}

/** Fold instrumentation events into one frame per caption. A trailing group is kept as "Done." */
export function reduceEvents(events: VizEvent[]): Frame[] {
  const state = draft();
  const frames: Frame[] = [];
  let cue: Cue | null = null;
  let dirty = false;

  const flush = (caption: string) => {
    frames.push(snapshot(state, caption, cue));
    clearTransient(state);
    cue = null;
    dirty = false;
  };

  for (const event of events) {
    if (event.op === 'caption') {
      const text = event.text.trim();
      if (!text) throw new Error('caption text is empty.');
      flush(text);
      continue;
    }
    cue = betterCue(cue, cueFor(state, event));
    apply(state, event);
    dirty = true;
  }
  if (dirty) flush('Done.');
  return frames;
}
