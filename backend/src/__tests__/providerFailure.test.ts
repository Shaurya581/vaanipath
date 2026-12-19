import express from 'express';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { providerFailure } from '../middleware/errorHandler.js';

afterEach(() => vi.restoreAllMocks());

// The Gemini SDK puts the whole reply in the message. It can repeat private text.
const failure = (status: number, reason: string, details: object[] = []) =>
  Object.assign(
    new Error(
      JSON.stringify({
        error: { code: status, message: 'private question AIzaPrivate', status: reason, details },
      })
    ),
    { status }
  );
const badKey = [{ '@type': 'ErrorInfo', reason: 'API_KEY_INVALID' }];

it.each([
  ['a refused key', failure(400, 'INVALID_ARGUMENT', badKey), 503, 'AI_NOT_CONFIGURED', 'API_KEY_INVALID'],
  ['a blocked project', failure(403, 'PERMISSION_DENIED'), 503, 'AI_NOT_CONFIGURED', 'PERMISSION_DENIED'],
  ['a used-up limit', failure(429, 'RESOURCE_EXHAUSTED'), 429, 'RATE_LIMITED', 'RESOURCE_EXHAUSTED'],
  ['a bad request', failure(400, 'INVALID_ARGUMENT'), 502, 'UPSTREAM_ERROR', 'INVALID_ARGUMENT'],
  ['a busy service', failure(503, 'UNAVAILABLE'), 502, 'UPSTREAM_ERROR', 'UNAVAILABLE'],
])('tells %s apart without exposing the reply', async (_name, error, status, code, reason) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = express().get('/', (_req, res) => providerFailure(res, error));
  const reply = await request(app).get('/').expect(status);
  expect(reply.body.code).toBe(code);
  expect(log).toHaveBeenCalledWith('[gemini] request failed', { status: error.status, reason });
  expect(JSON.stringify([reply.body, log.mock.calls])).not.toMatch(/private|AIza/i);
});
