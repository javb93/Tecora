export type AuthTokenProvider = () => Promise<string | null>;
type RequestMethod = 'GET' | 'POST';

export class APIClientError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'APIClientError';
    this.status = status;
    this.body = body;
  }
}

function getBaseURL() {
  const baseURL = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!baseURL) {
    throw new Error('Missing EXPO_PUBLIC_API_BASE_URL');
  }

  return baseURL.replace(/\/+$/, '');
}

export async function fetchAPI<T>(path: string, getToken: AuthTokenProvider): Promise<T> {
  return requestAPI<T>(path, getToken, { method: 'GET' });
}

export async function postAPI<T>(
  path: string,
  getToken: AuthTokenProvider,
  body: Record<string, unknown>,
): Promise<T> {
  return requestAPI<T>(path, getToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function buildAPIURL(path: string) {
  return `${getBaseURL()}${path}`;
}

async function requestAPI<T>(
  path: string,
  getToken: AuthTokenProvider,
  options: {
    method: RequestMethod;
    body?: string;
  },
): Promise<T> {
  const token = await getToken();
  if (!token) {
    throw new Error('Missing Clerk session token');
  }

  const response = await fetch(buildAPIURL(path), {
    method: options.method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body,
  });

  const rawBody = await response.text();
  const body = rawBody ? tryParseJSON(rawBody) : null;

  if (!response.ok) {
    const errorMessage =
      typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Request failed with status ${response.status}`;
    throw new APIClientError(errorMessage, response.status, body);
  }

  return body as T;
}

function tryParseJSON(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error('Invalid JSON response from API');
  }
}
