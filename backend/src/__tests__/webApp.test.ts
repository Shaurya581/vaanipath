import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';

const webRoot = mkdtempSync(join(tmpdir(), 'vaanipath-web-'));
mkdirSync(join(webRoot, 'assets'));
writeFileSync(join(webRoot, 'index.html'), '<title>VaaniPath</title>');
writeFileSync(join(webRoot, 'assets', 'app-1a2b.js'), 'export {};');
afterAll(() => rmSync(webRoot, { recursive: true, force: true }));

const settings = { NODE_ENV: 'production', ENABLE_DEMO_MODE: 'true' };
const app = createApp(loadEnv(settings), { webRoot });

describe('one server for the app and its API', () => {
  it.each(['/', '/auth', '/answer/q_1'])('opens %s in the browser app', async (path) => {
    const page = await request(app).get(path).expect(200);
    expect(page.text).toContain('VaaniPath');
    // A new release must be picked up at once.
    expect(page.headers['cache-control']).toBe('no-cache');
    expect(page.headers['x-content-type-options']).toBe('nosniff');
    expect(page.headers['permissions-policy']).toContain('microphone=(self)');
  });

  it('keeps versioned files and never answers a missing file with a page', async () => {
    const asset = await request(app).get('/assets/app-1a2b.js').expect(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    await request(app).get('/assets/gone.js').expect(404);
    await request(app).get('/..%2f..%2fpackage.json').expect(({ text }) => {
      expect(text).not.toContain('dependencies');
    });
  });

  it('never answers an API address with a page', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.headers['cache-control']).toBe('no-store');
    const missing = await request(app).get('/api/unknown').expect(404);
    expect(missing.body.error).toBe('Route not found');
  });

  it('does not count page files as API requests', async () => {
    const fresh = createApp(loadEnv(settings), { webRoot });
    for (let i = 0; i < 121; i++) await request(fresh).get('/assets/app-1a2b.js').expect(200);
    await request(fresh).get('/api/health').expect(200);
  });
});

describe('visitor limits behind one proxy', () => {
  const login = (server: ReturnType<typeof createApp>, forwarded: string) =>
    request(server)
      .post('/api/auth/demo')
      .set('X-Forwarded-For', forwarded)
      .send({ role: 'student' });

  it('counts each visitor separately and ignores an address the visitor invents', async () => {
    const server = createApp(loadEnv({ ...settings, TRUST_PROXY_HOPS: '1' }));
    for (let n = 0; n < 10; n++) await login(server, `10.9.9.${n}, 203.0.113.5`).expect(200);
    await login(server, '10.9.9.99, 203.0.113.5').expect(429);
    await login(server, '203.0.113.6').expect(200);
  });

  it('trusts no forwarded address by default', async () => {
    const server = createApp(loadEnv(settings));
    for (let n = 0; n < 10; n++) await login(server, `203.0.113.${n}`).expect(200);
    await login(server, '203.0.113.99').expect(429);
  });
});
