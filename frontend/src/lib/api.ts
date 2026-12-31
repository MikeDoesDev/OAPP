type Transport = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * A failed request. `status` is the HTTP status, or 0 when the server couldn't be reached at all. `code` is the
 * server's error code (e.g. CODE_EXPIRED), or '' when it gave none.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = '',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** True when a request failed because the device is offline or the server is unreachable. */
export function isOffline(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

// The offline banner listens here: every request reports whether the server was reachable.
const connectivityListeners = new Set<(reachable: boolean) => void>();

export function onConnectivity(listener: (reachable: boolean) => void): () => void {
  connectivityListeners.add(listener);
  return () => {
    connectivityListeners.delete(listener);
  };
}

function report(reachable: boolean) {
  connectivityListeners.forEach((listener) => listener(reachable));
}

// Told whenever the server answers 401: nobody is signed in here any more.
const signedOutListeners = new Set<() => void>();

export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => {
    signedOutListeners.delete(listener);
  };
}

export function createApi(transport: Transport) {
  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await transport(url, {...init, credentials: 'same-origin'});
    } catch {
      report(false);
      throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
    }
    report(true);
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    if (response.status === 401) signedOutListeners.forEach((listener) => listener());
    if (!response.ok) {
      const body = typeof data === 'object' && data !== null ? (data as {message?: unknown; code?: unknown}) : {};
      const message = typeof body.message === 'string' ? body.message : 'The server could not complete the request. Try again.';
      throw new ApiError(response.status, message, typeof body.code === 'string' ? body.code : '');
    }
    return data as T;
  }

  /** Every write carries the server's CSRF token, fetched fresh so an expired session fails cleanly. */
  async function csrfHeaders(): Promise<Record<string, string>> {
    const csrf = await request<{headerName: string; token: string}>('/api/csrf');
    return {[csrf.headerName]: csrf.token};
  }

  return {
    get: <T>(url: string) => request<T>(url),
    post: async <T>(url: string, body: unknown): Promise<T> => {
      const headers = await csrfHeaders();
      return request<T>(url, {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
    },
    put: async <T>(url: string, body: unknown): Promise<T> => {
      const headers = await csrfHeaders();
      return request<T>(url, {method: 'PUT', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
    },
    delete: async <T>(url: string, body: unknown): Promise<T> => {
      const headers = await csrfHeaders();
      return request<T>(url, {method: 'DELETE', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
    },
    /** Multipart upload (e.g. photos). The browser sets the multipart boundary, so no Content-Type header. */
    postForm: async <T>(url: string, form: FormData): Promise<T> => {
      const headers = await csrfHeaders();
      return request<T>(url, {method: 'POST', headers, body: form});
    },
  };
}

export const api = createApi((url, init) => fetch(url, init));

/** Builds "/path?a=1&b=2", skipping empty values. Keeps query strings out of the feature code. */
export function withQuery(path: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const query = Object.entries(params)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return query ? `${path}?${query}` : path;
}
