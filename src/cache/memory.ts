import type { CachedGeneration, GenerationCache } from './types.js';

export class MemoryCache implements GenerationCache {
  private readonly entries: CachedGeneration[] = [];
  private readonly videos = new Map<string, Blob>();

  async list(): Promise<CachedGeneration[]> {
    return this.entries.map((entry) => ({ ...entry }));
  }

  async put(entry: CachedGeneration): Promise<void> {
    const index = this.entries.findIndex((item) => item.id === entry.id);
    if (index >= 0) this.entries[index] = entry;
    else this.entries.push(entry);
  }

  async saveVideo(id: string, blob: Blob): Promise<void> {
    this.videos.set(id, blob);
  }

  async getVideo(id: string): Promise<Blob | null> {
    return this.videos.get(id) ?? null;
  }
}
