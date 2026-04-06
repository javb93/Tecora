import type {
  DownloadedAcceptancePdf,
  WorkAcceptanceResponse,
  WorkAcceptanceStatus,
  WorkAcceptanceSubmission,
} from './acceptance-types';
import * as FileSystem from 'expo-file-system/legacy';

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, '');
const apiVersionPrefix = '/api/v1';

export class AcceptanceApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'AcceptanceApiError';
  }
}

const getApiBaseUrl = () => {
  if (!apiBaseUrl) {
    throw new AcceptanceApiError(
      'Falta EXPO_PUBLIC_API_BASE_URL. Configura la URL del backend para enviar aceptaciones.',
    );
  }

  if (apiBaseUrl.endsWith(apiVersionPrefix)) {
    return apiBaseUrl;
  }

  return `${apiBaseUrl}${apiVersionPrefix}`;
};

const parseJsonSafely = async <T>(response: Response): Promise<T | null> => {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

const createHeaders = (token: string) => {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
};

const getDownloadHeaders = (token: string) => {
  return {
    Authorization: `Bearer ${token}`,
  };
};

export async function submitWorkAcceptance(
  payload: WorkAcceptanceSubmission,
  token: string,
): Promise<WorkAcceptanceResponse> {
  const baseUrl = getApiBaseUrl();
  const response = await fetch(`${baseUrl}/work-orders/${encodeURIComponent(payload.workOrderId)}/acceptance`, {
    method: 'POST',
    headers: createHeaders(token),
    body: JSON.stringify(payload),
  });

  const json = await parseJsonSafely<WorkAcceptanceResponse & { message?: string }>(response);

  if (!response.ok || response.status !== 202) {
    throw new AcceptanceApiError(
      json?.message || 'No se pudo registrar la aceptación de trabajo en el backend.',
      response.status,
    );
  }

  if (!json?.acceptanceId) {
    throw new AcceptanceApiError('El backend respondió sin el identificador de aceptación.');
  }

  return json;
}

export async function fetchWorkAcceptanceStatus(
  acceptanceId: string,
  token: string,
): Promise<WorkAcceptanceStatus> {
  const baseUrl = getApiBaseUrl();
  const response = await fetch(`${baseUrl}/acceptances/${encodeURIComponent(acceptanceId)}`, {
    headers: createHeaders(token),
  });
  const json = await parseJsonSafely<WorkAcceptanceStatus & { message?: string }>(response);

  if (!response.ok || !json?.acceptanceId) {
    throw new AcceptanceApiError(
      json?.message || 'No se pudo consultar el estado de la aceptación.',
      response.status,
    );
  }

  return json;
}

export async function downloadWorkAcceptancePdf(
  acceptanceId: string,
  token: string,
  pdfUrl?: string | null,
): Promise<DownloadedAcceptancePdf> {
  const baseUrl = getApiBaseUrl();
  const cacheDirectory = FileSystem.cacheDirectory;

  if (!cacheDirectory) {
    throw new AcceptanceApiError('No se encontró un directorio temporal para guardar el PDF.');
  }

  const targetUrl = pdfUrl || `${baseUrl}/acceptances/${encodeURIComponent(acceptanceId)}/pdf`;
  const filename = `acceptance-${acceptanceId}.pdf`;
  const targetPath = `${cacheDirectory}${filename}`;

  try {
    await FileSystem.deleteAsync(targetPath, { idempotent: true });
  } catch {
    // Ignore stale cache cleanup failures and retry the download.
  }

  const result = await FileSystem.downloadAsync(targetUrl, targetPath, {
    headers: getDownloadHeaders(token),
  });

  if (result.status !== 200) {
    try {
      await FileSystem.deleteAsync(targetPath, { idempotent: true });
    } catch {
      // Ignore cleanup errors after a failed download attempt.
    }

    switch (result.status) {
      case 401:
        throw new AcceptanceApiError(
          'Tu sesión ya no es válida para descargar el PDF. Vuelve a iniciar sesión e inténtalo otra vez.',
          result.status,
        );
      case 403:
        throw new AcceptanceApiError(
          'No tienes acceso para descargar este PDF.',
          result.status,
        );
      case 404:
        throw new AcceptanceApiError(
          'El PDF todavía no está listo. Actualiza el estado e inténtalo de nuevo en unos segundos.',
          result.status,
        );
      default:
        throw new AcceptanceApiError(
          'No se pudo descargar el PDF generado por el backend.',
          result.status,
        );
    }
  }

  const contentType = getHeaderValue(result.headers, 'content-type') || 'application/pdf';
  if (!contentType.toLowerCase().includes('application/pdf')) {
    try {
      await FileSystem.deleteAsync(targetPath, { idempotent: true });
    } catch {
      // Ignore cleanup errors after an invalid download.
    }

    throw new AcceptanceApiError(
      'El backend respondió con un archivo que no es PDF.',
      result.status,
    );
  }

  return {
    uri: result.uri,
    filename,
    contentType,
  };
}

function getHeaderValue(headers: Record<string, string> | undefined, headerName: string) {
  if (!headers) {
    return null;
  }

  const normalizedName = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === normalizedName) {
      return value;
    }
  }

  return null;
}
