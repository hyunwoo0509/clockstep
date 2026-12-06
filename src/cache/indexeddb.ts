import type { CachedGeneration, GenerationCache } from './types.js';

const DB_NAME = 'clockstep';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('generations')) db.createObjectStore('generations', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB.'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

export class IndexedDbCache implements GenerationCache {
  private db: IDBDatabase | null = null;

  private async database(): Promise<IDBDatabase> {
    if (!this.db) this.db = await openDb();
    return this.db;
  }

  async list(): Promise<CachedGeneration[]> {
    const db = await this.database();
    const rows = await requestToPromise(db.transaction('generations', 'readonly').objectStore('generations').getAll());
    return (rows as CachedGeneration[]).sort((a, b) => b.createdAt - a.createdAt);
  }

  async put(entry: CachedGeneration): Promise<void> {
    const db = await this.database();
    await requestToPromise(db.transaction('generations', 'readwrite').objectStore('generations').put(entry));
  }

  async saveVideo(id: string, blob: Blob): Promise<void> {
    const db = await this.database();
    await requestToPromise(db.transaction('videos', 'readwrite').objectStore('videos').put(blob, id));
  }

  async getVideo(id: string): Promise<Blob | null> {
    const db = await this.database();
    const blob = await requestToPromise(db.transaction('videos', 'readonly').objectStore('videos').get(id));
    return blob instanceof Blob ? blob : null;
  }
}
