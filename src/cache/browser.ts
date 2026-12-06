import { seedDemos } from '../demos/catalog';
import type { GenerationCache } from './types';
import { IndexedDbCache } from './indexeddb';
import { MemoryCache } from './memory';

/** Prefer IndexedDB. If the browser blocks it, keep the library in memory for this tab. */
export async function openAppCache(): Promise<GenerationCache> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is unavailable.');
    const cache = new IndexedDbCache();
    await seedDemos(cache);
    return cache;
  } catch {
    const cache = new MemoryCache();
    await seedDemos(cache);
    return cache;
  }
}
