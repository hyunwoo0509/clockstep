import type { Trace } from '../core/types';
import type { CaseResult } from '../sandbox/execute';

/** A verified generation. Video is not stored here; it is re-rendered from the trace. */
export interface CachedGeneration {
  id: string;
  problemId: string;
  aliases: string[];
  problemTitle: string;
  problemText: string;
  approachId: string;
  approachLabel: string;
  summary: string;
  time: string;
  space: string;
  hook: string;
  code: string;
  visualizeInput: unknown;
  tests: CaseResult[];
  trace: Trace;
  provider: string;
  model: string;
  steps: number;
  firstTry: boolean;
  retries: number;
  latencyMs: number;
  createdAt: number;
  score: number;
}

/**
 * Storage seam. IndexedDB is the browser implementation.
 * A future shared library implements the same methods over HTTP.
 * See `RemoteSharedCache` and the README. Do not put video bytes in the shared store.
 */
export interface GenerationCache {
  list(): Promise<CachedGeneration[]>;
  put(entry: CachedGeneration): Promise<void>;
  saveVideo(id: string, blob: Blob): Promise<void>;
  getVideo(id: string): Promise<Blob | null>;
}
