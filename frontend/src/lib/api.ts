type Transport = (url: string, init?: RequestInit) => Promise<Response>;
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
export function createApi(transport: Transport) {
  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await transport(url, {...init, credentials: 'same-origin'});
    } catch {
      throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    if (!response.ok) {
      const message =
        typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string'
          ? data.message
          : 'The server could not complete the request. Try again.';
      throw new ApiError(response.status, message);
    }
    return data as T;
  }
  return {
    get: <T>(url: string) => request<T>(url),
    post: async <T>(url: string, body: unknown): Promise<T> => {
      const csrf = await request<{headerName: string; token: string}>('/api/csrf');
      return request<T>(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', [csrf.headerName]: csrf.token},
        body: JSON.stringify(body),
      });
    },
    /** Multipart upload (e.g. photos). The browser sets the multipart boundary, so no Content-Type header. */
    postForm: async <T>(url: string, form: FormData): Promise<T> => {
      const csrf = await request<{headerName: string; token: string}>('/api/csrf');
      return request<T>(url, {method: 'POST', headers: {[csrf.headerName]: csrf.token}, body: form});
    },
  };
}
export const api = createApi((url, init) => fetch(url, init));
