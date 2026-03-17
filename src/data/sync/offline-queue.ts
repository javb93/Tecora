import AsyncStorage from '@react-native-async-storage/async-storage';

export type SyncOperationType = 'create' | 'update' | 'delete';

export type SyncOperation<TEntity = unknown> = {
  id: string;
  entity: string;
  type: SyncOperationType;
  payload: TEntity;
  queuedAt: string;
};

const OFFLINE_QUEUE_KEY = 'tecora:offline-queue';

export const readQueue = async (): Promise<SyncOperation[]> => {
  const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
  if (!raw) {
    return [];
  }

  return (JSON.parse(raw) as SyncOperation[]) || [];
};

export const enqueueSyncOperation = async <TEntity = unknown>(
  operation: Omit<SyncOperation<TEntity>, 'id' | 'queuedAt'>,
): Promise<SyncOperation<TEntity>> => {
  const queue = await readQueue();
  const next = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
    ...operation,
  };

  await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify([next, ...queue]));
  return next;
};

export const clearQueue = async () => {
  await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
};

export const removeOperation = async (operationId: string) => {
  const queue = await readQueue();
  await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue.filter(item => item.id !== operationId)));
};
