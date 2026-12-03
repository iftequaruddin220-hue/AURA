export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Fetch a same-origin JSON endpoint with a timeout and a consistent error shape. */
export async function postJson<T>(
  path: string,
  body: unknown,
  timeoutMs = 60_000
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof payload?.error === 'string'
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
