export type SyncContract<TPayload = unknown> = {
  entity: string;
  lastUpdatedAt: string;
  pendingOperations: Array<{
    id: string;
    type: 'create' | 'update' | 'delete';
    payload: TPayload;
    queuedAt: string;
  }>;
  status: 'idle' | 'ready-to-sync' | 'syncing';
};

export interface DataAccess<TEntity> {
  getFromCache: (id: string) => Promise<TEntity | null>;
  saveToCache: (item: TEntity) => Promise<void>;
  syncState: () => Promise<SyncContract>;
}

export function createInMemoryDataAdapter<TEntity>(seed: Array<TEntity>): DataAccess<TEntity> {
  const cache = new Map<string, TEntity>();

  seed.forEach(item => {
    const key = (item as { id?: string }).id;
    if (key) {
      cache.set(key, item);
    }
  });

  const syncState: SyncContract = {
    entity: 'generic',
    lastUpdatedAt: new Date().toISOString(),
    pendingOperations: [],
    status: 'idle',
  };

  return {
    getFromCache: async (id: string) => {
      return cache.get(id) ?? null;
    },
    saveToCache: async (item: TEntity) => {
      const key = (item as { id?: string }).id;
      if (!key) {
        return;
      }
      cache.set(key, item);
      syncState.status = 'ready-to-sync';
      syncState.lastUpdatedAt = new Date().toISOString();
    },
    syncState: async () => {
      return syncState;
    },
  };
}
