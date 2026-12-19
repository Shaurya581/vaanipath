import { MissingAiConfiguration } from '../services/providerError.js';
import type { ErrorRequestHandler, Response } from 'express';
import multer from 'multer';
import { HttpError } from './upload.js';

const codes: Record<number, string> = {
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
};

export function sendError(res: Response, status: number, error: string) {
  res.status(status).json({ code: codes[status] ?? codes[500], error });
}

export function providerFailure(res: Response, error: unknown) {
  if (error instanceof MissingAiConfiguration) {
    res.status(503).json({ code: 'AI_NOT_CONFIGURED', error: 'AI service is not configured.' });
    return;
  }
  const cause = error as { name?: string; status?: number };
  if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError' || cause?.status === 504) {
    sendError(res, 504, 'Service timed out');
  } else {
    sendError(res, 502, 'Unable to complete your request. Please try again.');
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) {
    sendError(
      res,
      ['LIMIT_FILE_SIZE', 'LIMIT_FIELD_VALUE'].includes(err.code) ? 413 : 400,
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed size.'
        : 'Invalid file upload request.'
    );
  } else if (err instanceof HttpError) {
    sendError(res, err.status, err.message);
  } else if (err?.type === 'entity.too.large') {
    sendError(res, 413, 'Request too large');
  } else if (
    err?.type === 'entity.parse.failed' ||
    err?.status === 400 ||
    /^(Multipart: |Unexpected end of form|Malformed part header)/.test(err?.message ?? '')
  ) {
    sendError(res, 400, 'Invalid request body');
  } else {
    sendError(res, 500, 'Internal server error');
  }
};
