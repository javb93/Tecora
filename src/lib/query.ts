import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      gcTime: 1000 * 60 * 30,
      retry: 1,
    },
    mutations: {
      retry: 1,
    },
  },
});

export const queryCachePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'tecora-rn-query-cache',
  throttleTime: 500,
});
