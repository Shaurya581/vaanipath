import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';

describe('GET /api/health', () => {
  it('returns 200 with service configuration flags', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
    });
    expect(typeof res.body.geminiConfigured).toBe('boolean');
    expect(typeof res.body.firebaseConfigured).toBe('boolean');
    expect(typeof res.body.demoModeEnabled).toBe('boolean');
  });
});

describe('loadEnv demo mode configuration', () => {
  it('disables demoModeEnabled by default in production', () => {
    const prodConfig = loadEnv({ NODE_ENV: 'production' });
    expect(prodConfig.demoModeEnabled).toBe(false);
  });

  it('allows explicit ENABLE_DEMO_MODE override', () => {
    const prodWithDemo = loadEnv({ NODE_ENV: 'production', ENABLE_DEMO_MODE: 'true' });
    expect(prodWithDemo.demoModeEnabled).toBe(true);

    const devWithoutDemo = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'false' });
    expect(devWithoutDemo.demoModeEnabled).toBe(false);
  });
});
