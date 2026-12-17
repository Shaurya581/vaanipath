import type { ZodType } from 'zod';

const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '';
const statusCodes = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  502: 'UPSTREAM_ERROR',
  503: 'UNAVAILABLE',
  504: 'TIMEOUT',
} as const;
type ErrorCode = (typeof statusCodes)[keyof typeof statusCodes] | 'INVALID_RESPONSE' | 'NETWORK';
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
  method?: 'POST' | 'PATCH';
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
      // The HTTP status is authoritative, including for non-JSON proxy errors.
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
