/** Shared contract: instrumentation events reduce to frames. The player, sound, and exporter all read frames. */

export type Wave = 'square' | 'triangle' | 'noise';

export interface Cue {
  freqs: number[];
  wave: Wave;
  note: number;
  gain: number;
  priority: number;
}

export type VizEvent =
  | { op: 'caption'; text: string }
  | { op: 'var'; name: string; value: string }
  | { op: 'array'; name: string; values: number[] }
  | { op: 'compare'; name: string; i: number; j: number }
  | { op: 'swap'; name: string; i: number; j: number }
  | { op: 'write'; name: string; i: number; value: number }
  | { op: 'pointer'; name: string; label: string; index: number | null }
  | { op: 'mark'; name: string; index: number; role: string }
  | { op: 'marks'; name: string; lo: number; hi: number; role: string }
  | { op: 'hash'; name: string }
  | { op: 'group'; name: string }
  | { op: 'put'; name: string; key: string; value: string }
  | { op: 'lookup'; name: string; key: string }
  | { op: 'drop'; name: string; key: string }
  | { op: 'stack'; name: string }
  | { op: 'queue'; name: string }
  | { op: 'push'; name: string; value: string }
  | { op: 'pop'; name: string }
  | { op: 'enqueue'; name: string; value: string }
  | { op: 'dequeue'; name: string }
  | { op: 'grid'; name: string; rows: string[] }
  | { op: 'paint'; name: string; r: number; c: number; mark: string }
  | { op: 'graph'; name: string; nodes: GraphNodeInput[]; edges: GraphEdgeInput[] }
  | { op: 'visit'; name: string; id: string; mark: string; label?: string }
  | { op: 'link'; name: string; from: string; to: string; mark: string }
  | { op: 'table'; name: string; rows: number; cols: number }
  | { op: 'cell'; name: string; r: number; c: number; value: string; role?: string };

export interface GraphNodeInput {
  id: string;
  x?: number;
  y?: number;
  label?: string;
}

export interface GraphEdgeInput {
  from: string;
  to: string;
  weight?: number | string;
}

export interface ArrayView {
  name: string;
  values: number[];
  roles: string[];
  pointers: { label: string; index: number }[];
}

export interface PairView {
  k: string;
  v: string;
  hot: boolean;
}

export interface CollectionView {
  name: string;
  kind: 'map' | 'set' | 'stack' | 'queue';
  pairs: PairView[];
  flash: string | null;
}

export interface GridView {
  name: string;
  cols: number;
  rows: number;
  cells: { text: string; mark: string }[];
}

export interface GraphView {
  name: string;
  nodes: { id: string; x: number; y: number; mark: string; label: string }[];
  edges: { from: string; to: string; weight: string; mark: string }[];
}

export interface TableView {
  name: string;
  rows: number;
  cols: number;
  cells: { value: string; role: string }[];
}

export interface VarView {
  name: string;
  value: string;
}

export interface Board {
  arrays: ArrayView[];
  collections: CollectionView[];
  grids: GridView[];
  graphs: GraphView[];
  tables: TableView[];
  variables: VarView[];
}

export interface Frame {
  caption: string;
  cue: Cue | null;
  board: Board;
}

export interface Trace {
  events: VizEvent[];
  frames: Frame[];
}

export const ROLES = [
  'idle',
  'compare',
  'swap',
  'pivot',
  'sorted',
  'window',
  'found',
  'discarded',
  'write',
  'active',
  'path',
  'current',
  'frontier',
  'visited',
] as const;

export type RoleName = (typeof ROLES)[number];

export const TRANSIENT_ROLES = new Set<string>(['compare', 'swap', 'write', 'active', 'current']);

export const STEP_CAP = 1600;
export const TIME_LIMIT_MS = 2500;
export const MIN_FRAMES = 3;
export const MAX_CODE_CHARS = 20000;
export const MIN_PROBLEM_CHARS = 3;
export const MAX_PROBLEM_CHARS = 8000;
