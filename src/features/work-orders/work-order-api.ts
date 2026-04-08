import { fetchAPI, type AuthTokenProvider } from '../../lib/api-client';
import type { ListWorkOrdersResponse, WorkOrder } from './work-order-types';

export async function listWorkOrders(getToken: AuthTokenProvider): Promise<WorkOrder[]> {
  const payload = await fetchAPI<ListWorkOrdersResponse>('/api/v1/work-orders', getToken);

  if (!payload || !Array.isArray(payload.workOrders)) {
    throw new Error('Invalid work orders payload');
  }

  return payload.workOrders.map(parseWorkOrder);
}

function parseWorkOrder(value: unknown): WorkOrder {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid work order item');
  }

  const entry = value as Record<string, unknown>;

  return {
    id: requiredString(entry.id, 'id'),
    organizationId: requiredString(entry.organizationId, 'organizationId'),
    workOrderId: requiredString(entry.workOrderId, 'workOrderId'),
    customerName: requiredString(entry.customerName, 'customerName'),
    customerAddress: requiredString(entry.customerAddress, 'customerAddress'),
    jobDate: requiredString(entry.jobDate, 'jobDate'),
    createdAt: requiredString(entry.createdAt, 'createdAt'),
    updatedAt: requiredString(entry.updatedAt, 'updatedAt'),
    customerEmail: optionalString(entry.customerEmail),
    customerPhone: optionalString(entry.customerPhone),
    status: optionalString(entry.status),
    deletedAt: optionalString(entry.deletedAt),
  };
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Invalid work order field: ${field}`);
  }

  return value;
}

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}
