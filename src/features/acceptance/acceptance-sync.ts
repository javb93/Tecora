import {
  enqueueSyncOperation,
  readQueue,
  removeOperation,
  type SyncOperation,
} from '../../data/sync/offline-queue';
import { AcceptanceApiError, submitWorkAcceptance } from './acceptance-api';
import type { WorkAcceptanceResponse, WorkAcceptanceSubmission } from './acceptance-types';

export const ACCEPTANCE_QUEUE_ENTITY = 'work-acceptance-submission';

export type QueuedAcceptancePayload = {
  submission: WorkAcceptanceSubmission;
};

export async function queueAcceptanceSubmission(submission: WorkAcceptanceSubmission) {
  return enqueueSyncOperation<QueuedAcceptancePayload>({
    entity: ACCEPTANCE_QUEUE_ENTITY,
    type: 'create',
    payload: { submission },
  });
}

export async function flushQueuedAcceptanceSubmissions(
  token: string,
): Promise<Array<{ queueId: string; response: WorkAcceptanceResponse }>> {
  const queue = await readQueue();
  const acceptanceOperations = queue.filter(isAcceptanceOperation);
  const processed: Array<{ queueId: string; response: WorkAcceptanceResponse }> = [];

  for (const operation of acceptanceOperations) {
    try {
      const response = await submitWorkAcceptance(operation.payload.submission, token);
      await removeOperation(operation.id);
      processed.push({ queueId: operation.id, response });
    } catch (error) {
      if (error instanceof AcceptanceApiError && error.status && error.status >= 400 && error.status < 500) {
        await removeOperation(operation.id);
      }

      break;
    }
  }

  return processed;
}

function isAcceptanceOperation(
  operation: SyncOperation,
): operation is SyncOperation<QueuedAcceptancePayload> {
  return operation.entity === ACCEPTANCE_QUEUE_ENTITY && operation.type === 'create';
}
