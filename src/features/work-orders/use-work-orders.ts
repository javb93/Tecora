import { useAuth } from '@clerk/clerk-expo';
import { useQuery } from '@tanstack/react-query';

import { listWorkOrders } from './work-order-api';

export function useWorkOrders() {
  const { getToken, isSignedIn } = useAuth();

  return useQuery({
    queryKey: ['work-orders'],
    queryFn: async () => listWorkOrders(getToken),
    enabled: isSignedIn,
  });
}
