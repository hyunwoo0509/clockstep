import type { CachedGeneration, GenerationCache } from './types.js';

/**
 * Contract for a future shared library. Not wired to a server.
 *
 *   GET  {base}/v1/generations?problemId={id}
 *   PUT  {base}/v1/generations     body: CachedGeneration (no video)
 *   GET  {base}/v1/generations/{id}
 *
 * Reads can be public. Writes should be moderated before they become the default
 * for other people. Video files stay on the client and are rendered from `trace`.
 * Similarity search can stay on the client: download the problem texts, then run
 * `fuzzyCandidates`. A server index is optional and should use the same token Jaccard.
 */
export const REMOTE_CACHE_CONTRACT = {
  list: 'GET /v1/generations?problemId={id}',
  put: 'PUT /v1/generations',
  read: 'GET /v1/generations/{id}',
  notes: 'Store traces and code, never rendered video. Confirm fuzzy matches on the client.',
} as const;

export class RemoteSharedCache implements GenerationCache {
  constructor(private readonly baseUrl: string) {}

  private unavailable(): never {
    throw new Error(
      `Shared cache is not connected (${this.baseUrl}). ${REMOTE_CACHE_CONTRACT.list} reads traces and ${REMOTE_CACHE_CONTRACT.put} would store a CachedGeneration JSON document. No backend is included in this build.`,
    );
  }

  list(): Promise<CachedGeneration[]> {
    this.unavailable();
  }

  put(): Promise<void> {
    this.unavailable();
  }

  saveVideo(): Promise<void> {
    throw new Error('Shared cache does not store video. Re-render the trace locally.');
  }

  getVideo(_id: string): Promise<Blob | null> {
    return Promise.resolve(null);
  }
}
