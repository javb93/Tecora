import * as FileSystem from 'expo-file-system/legacy';

import { buildAPIURL, fetchAPI, postAPI, type AuthTokenProvider } from '../../lib/api-client';
import type { AcceptedResponse, AcceptanceStatusResponse, AcceptanceSubmission } from './acceptance-types';

export async function submitAcceptance(
  workOrderId: string,
  submission: AcceptanceSubmission,
  getToken: AuthTokenProvider,
) {
  return postAPI<AcceptedResponse>(`/api/v1/work-orders/${encodeURIComponent(workOrderId)}/acceptance`, getToken, submission);
}

export async function getAcceptanceStatus(acceptanceId: string, getToken: AuthTokenProvider) {
  return fetchAPI<AcceptanceStatusResponse>(`/api/v1/acceptances/${encodeURIComponent(acceptanceId)}`, getToken);
}

export async function downloadAcceptancePDF(
  acceptanceId: string,
  pdfURL: string,
  getToken: AuthTokenProvider,
) {
  const token = await getToken();
  if (!token) {
    throw new Error('Missing Clerk session token');
  }

  const directory = FileSystem.documentDirectory;
  if (!directory) {
    throw new Error('No local document directory is available');
  }

  const fileURI = `${directory}acceptance-${acceptanceId}.pdf`;
  const result = await FileSystem.downloadAsync(pdfURL, fileURI, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  return result.uri;
}

export function getAcceptancePDFURL(acceptanceId: string) {
  return buildAPIURL(`/api/v1/acceptances/${encodeURIComponent(acceptanceId)}/pdf`);
}
