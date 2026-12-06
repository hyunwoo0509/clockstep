import type { CachedGeneration } from './types.js';
import type { SharedLibrary } from '../llm/generate.js';

export function browserSharedLibrary(): SharedLibrary {
  return {
    async lookup(ids, approachId) {
      for (const id of ids) {
        try {
          const response = await fetch(`/api/generations?problemId=${encodeURIComponent(id)}&approachId=${encodeURIComponent(approachId)}`);
          if (!response.ok) continue;
          const data = (await response.json()) as { generation?: CachedGeneration | null };
          if (data.generation?.trace?.frames?.length) return data.generation;
        } catch {
          return null;
        }
      }
      return null;
    },
    async store(entry) {
      await fetch('/api/generations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(entry),
      });
    },
  };
}

export async function fetchHostedQuota(): Promise<{ remaining: number; limit: number } | null> {
  try {
    const response = await fetch('/api/quota');
    if (!response.ok) return null;
    const data = (await response.json()) as { remaining?: unknown; limit?: unknown };
    if (typeof data.remaining !== 'number' || typeof data.limit !== 'number') return null;
    return { remaining: data.remaining, limit: data.limit };
  } catch {
    return null;
  }
}
