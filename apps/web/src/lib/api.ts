const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

const ACCESS_KEY = 'cmp_zw_access_token';
const REFRESH_KEY = 'cmp_zw_refresh_token';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(ACCESS_KEY);
}

export function setAuthTokens(accessToken: string, refreshToken?: string) {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) {
    window.sessionStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export function clearAuthTokens() {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(ACCESS_KEY);
  window.sessionStorage.removeItem(REFRESH_KEY);
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    idempotencyKey?: string;
    retries?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, idempotencyKey, retries = method === 'GET' ? 2 : 0 } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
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
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        const msg = json?.error?.message || json?.message || `Request failed (${res.status})`;
        const code = json?.error?.code || 'API_ERROR';
        throw new ApiClientError(msg, code, res.status);
      }
      return (json.data ?? json) as T;
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      if (attempt < retries) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      throw new ApiClientError(
        'Cannot reach Carry My Parcel ZW API. Check your internet connection or verify the API server is running.',
        'NETWORK_ERROR',
        0,
      );
    }
  }
}
