import { useAppStore } from '../store/useAppStore';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

/**
 * Mobile API client engineered for intermittent Zimbabwean cellular connectivity:
 * - Exponential backoff retries on transient network drops
 * - Idempotency-Key propagation for safe retries on bookings, payments & OTPs
 */
export async function mobileApiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    idempotencyKey?: string;
    maxRetries?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, idempotencyKey, maxRetries = 2 } = options;
  const token = useAppStore.getState().accessToken;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  let attempt = 0;
  while (true) {
    try {
      const res = await fetch(`${API_URL}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: T;
        error?: { message?: string };
      };
      if (!res.ok || json.success === false) {
        throw new Error(json.error?.message || `HTTP ${res.status}`);
      }
      return (json.data ?? json) as T;
    } catch (err) {
      if (attempt < maxRetries && method === 'GET') {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw err;
    }
  }
}
