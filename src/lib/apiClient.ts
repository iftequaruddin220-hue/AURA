export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequestOptions {
  timeoutMs?: number;
  token?: string | null;
  headers?: Record<string, string>;
}

async function requestJson<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options: ApiRequestOptions = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers || {}),
  };

  try {
    const response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        typeof payload?.error === 'string'
          ? payload.error.slice(0, 300)
          : 'The service could not complete this request.';
      throw new ApiError(message, response.status);
    }
    if (!payload || typeof payload !== 'object') {
      throw new ApiError('The service returned an invalid response.', response.status);
    }
    return payload as T;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError('The request timed out. Try again shortly.', 408);
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError('The service could not be reached. Check your connection and try again.', 0);
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Fetch a same-origin JSON endpoint via GET with optional Bearer auth. */
export async function getJson<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return requestJson<T>('GET', path, undefined, options);
}

/** Post JSON to a same-origin endpoint with optional Bearer auth or legacy timeout number. */
export async function postJson<T>(
  path: string,
  body: unknown,
  timeoutOrOptions: number | ApiRequestOptions = 60_000
): Promise<T> {
  const options: ApiRequestOptions =
    typeof timeoutOrOptions === 'number' ? { timeoutMs: timeoutOrOptions } : timeoutOrOptions;
  return requestJson<T>('POST', path, body, options);
}

/** Patch JSON on a same-origin endpoint with optional Bearer auth. */
export async function patchJson<T>(
  path: string,
  body: unknown,
  options: ApiRequestOptions = {}
): Promise<T> {
  return requestJson<T>('PATCH', path, body, options);
}

/** Delete a resource on a same-origin JSON endpoint with optional Bearer auth. */
export async function deleteJson<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return requestJson<T>('DELETE', path, undefined, options);
}
