import type { ZodType } from 'zod';

const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '';
const statusCodes = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'NO_AUDIO',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  502: 'UPSTREAM_ERROR',
  503: 'UNAVAILABLE',
  504: 'TIMEOUT',
} as const;
type ErrorCode =
  | (typeof statusCodes)[keyof typeof statusCodes]
  | 'INVALID_RESPONSE'
  | 'NETWORK'
  | 'AI_NOT_CONFIGURED';
export type TokenSource = string | ((() => Promise<string>) & { onUnauthorized?: () => void });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode
  ) {
    super(code);
  }
}

interface Options {
  token?: TokenSource;
  method?: 'POST' | 'PATCH' | 'DELETE';
  body?: FormData | string;
}

export async function requestJson<T>(
  schema: ZodType<T>,
  path: string,
  { token, ...options }: Options = {}
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => {
        reject(new ApiError(504, 'TIMEOUT'));
        controller.abort();
      },
      path.startsWith('/api/auth/') || path === '/api/health' ? 15_000 : 60_000
    );
  });

  async function send() {
    const headers = new Headers();
    if (token !== undefined) {
      const value = typeof token === 'function' ? await token() : token;
      if (!value) throw new ApiError(401, 'UNAUTHORIZED');
      headers.set('Authorization', `Bearer ${value}`);
    }
    if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
    const response = await fetch(API_BASE + path, {
      ...options,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      // Only recognize a known subtype of 503. Never display raw provider errors.
      if (
        response.status === 503 &&
        (await response.json().catch(() => null))?.code === 'AI_NOT_CONFIGURED'
      ) {
        throw new ApiError(503, 'AI_NOT_CONFIGURED');
      }
      const code = statusCodes[response.status as keyof typeof statusCodes] ?? 'INTERNAL_ERROR';
      throw new ApiError(response.status, code);
    }
    const result = schema.safeParse(await response.json().catch(() => null));
    if (!result.success) throw new ApiError(response.status, 'INVALID_RESPONSE');
    return result.data;
  }

  try {
    return await Promise.race([send(), timeout]);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401 && typeof token === 'function') token.onUnauthorized?.();
      throw error;
    }
    throw new ApiError(0, 'NETWORK');
  } finally {
    clearTimeout(timer!);
  }
}

export function uploadFormWithProgress<T>(
  schema: ZodType<T>,
  path: string,
  token: TokenSource,
  body: FormData,
  onProgress: (percent: number) => void
): Promise<T> {
  return new Promise(async (resolve, reject) => {
    let value: string;
    try {
      value = typeof token === 'function' ? await token() : token;
      if (!value) throw new ApiError(401, 'UNAUTHORIZED');
    } catch (error) {
      reject(error instanceof ApiError ? error : new ApiError(0, 'NETWORK'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_BASE + path);
    xhr.timeout = 60_000;
    xhr.setRequestHeader('Authorization', `Bearer ${value}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK'));
    xhr.ontimeout = () => reject(new ApiError(504, 'TIMEOUT'));
    xhr.onload = () => {
      if (xhr.status === 401 && typeof token === 'function') token.onUnauthorized?.();
      if (xhr.status < 200 || xhr.status >= 300) {
        let code: ErrorCode = statusCodes[xhr.status as keyof typeof statusCodes] ?? 'INTERNAL_ERROR';
        try {
          if (xhr.status === 503 && JSON.parse(xhr.responseText)?.code === 'AI_NOT_CONFIGURED') {
            code = 'AI_NOT_CONFIGURED';
          }
        } catch {
          // Keep the status-derived safe error.
        }
        reject(new ApiError(xhr.status, code));
        return;
      }
      const parsed = schema.safeParse(JSON.parse(xhr.responseText));
      if (!parsed.success) reject(new ApiError(xhr.status, 'INVALID_RESPONSE'));
      else resolve(parsed.data);
    };
    xhr.send(body);
  });
}
