import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/index.js';
import { loadEnv } from '../src/config/env.js';
const read = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
it('routes the API before SPA navigation and uses the checked-in Firestore policies', () => {
  const config = JSON.parse(read('firebase.json'));
  expect(config.hosting.public).toBe('frontend/dist');
  expect(config.hosting.rewrites).toEqual([
    { source: '/api/**', run: { serviceId: 'vaanipath-api', region: 'us-central1' } },
    { source: '**', destination: '/index.html' },
  ]);
  expect(config.firestore).toEqual({
    rules: 'firebase/firestore.rules',
    indexes: 'firebase/firestore.indexes.json',
  });
});
it('packages the chapter data alongside the production backend and excludes local secrets', () => {
  const docker = read('Dockerfile');
  expect(docker).toContain('COPY firebase/seed');
  expect(docker).toContain('USER node');
  expect(read('.dockerignore').split('\n')).toContain('**/.env*');
  // Demo answers are matched and spoken with these files.
  expect(docker).toContain('COPY backend/voice/recordings ./voice/recordings');
  expect(read('.dockerignore').split('\n')).toContain('!backend/voice/recordings/**');
});
it('puts the browser app in the container and uploads only what the build needs', () => {
  expect(read('Dockerfile')).toContain('COPY --from=web /app/frontend/dist /app/frontend/dist');
  const rules = (path: string) =>
    read(path).split('\n').filter((line) => line && !line.startsWith('#'));
  const upload = rules('.gcloudignore');
  expect(upload.filter((line) => line !== '!Dockerfile' && line !== '!.dockerignore')).toEqual(
    rules('.dockerignore')
  );
  expect(upload).toEqual(expect.arrayContaining(['!Dockerfile', '!.dockerignore', '**/.env*']));
});
it('publishes live Gemini answers with the key in Secret Manager', () => {
  const script = read('deploy/cloud-run.sh');
  const settings = Object.fromEntries(
    /--set-env-vars "([^"]+)"/.exec(script)![1].split(',').map((pair) => pair.split('='))
  );
  expect(settings).not.toHaveProperty('GEMINI_API_KEY');
  expect(script).toContain('--set-secrets "GEMINI_API_KEY=');
  expect(script).toContain('--max-instances 1 ');
  const config = loadEnv({ ...settings, GEMINI_API_KEY: 'test-only' });
  expect(config).toMatchObject({
    nodeEnv: 'production',
    aiMode: 'gemini',
    demoModeEnabled: true,
    trustProxyHops: 1,
  });
});
it('starts the same live release from the repository root', () => {
  const { start } = JSON.parse(read('package.json')).scripts;
  const settings = Object.fromEntries(
    [...start.matchAll(/([A-Z_]+)=(\w+)/g)].map(([, name, value]) => [name, value])
  );
  expect(start).toMatch(/ PORT=\$\{PORT:-3000\} node backend\/dist\/index\.js$/);
  expect(settings).not.toHaveProperty('GEMINI_API_KEY');
  expect(loadEnv(settings)).toMatchObject({
    nodeEnv: 'production',
    aiMode: 'gemini',
    demoModeEnabled: true,
    trustProxyHops: 1,
  });
});
it('needs one plain install at the root, with the versions the two parts are tested with', () => {
  const { scripts, dependencies } = JSON.parse(read('package.json'));
  // Hosts may skip install scripts, so the start must not depend on one.
  expect(Object.keys(scripts).sort()).toEqual(['build', 'dev', 'start']);
  for (const part of ['backend', 'frontend']) {
    const { packages } = JSON.parse(read(part + '/package-lock.json'));
    for (const name of Object.keys(packages[''].dependencies)) {
      if (name === 'firebase') {
        // The root build takes only these two parts of the large "firebase" package.
        const parts = packages['node_modules/firebase'].dependencies;
        for (const item of ['@firebase/app', '@firebase/auth'])
          expect([item, dependencies[item]]).toEqual([item, parts[item]]);
      } else
        expect([name, dependencies[name]]).toEqual([name, packages['node_modules/' + name].version]);
    }
  }
});
it('supports explicitly configured Cloud Run identity while rejecting ambiguous credential modes', () => {
  const settings = { NODE_ENV: 'production', FIREBASE_PROJECT_ID: 'demo-vaanipath' };
  expect(loadEnv(settings).firebaseConfigured).toBe(false);
  expect(loadEnv({ ...settings, FIREBASE_USE_ADC: 'true' }).firebaseConfigured).toBe(true);
  expect(() =>
    loadEnv({ ...settings, FIREBASE_USE_ADC: 'true', FIREBASE_PRIVATE_KEY: 'dummy' })
  ).toThrow();
  expect(() => loadEnv({ FIREBASE_USE_ADC: 'true' })).toThrow();
});
it('does not open demo sessions when copying sample settings into production', () => {
  expect(read('backend/.env.example')).not.toMatch(/^ENABLE_DEMO_MODE=true/m);
});
it('allows only the configured origin for cross-origin authentication', async () => {
  const origin = 'https://vaanipath.example';
  const app = createApp(loadEnv({ NODE_ENV: 'production', FRONTEND_ORIGIN: origin }));
  const preflight = async (value: string) =>
    request(app)
      .options('/api/auth/me')
      .set('Origin', value)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type');
  const allowed = await preflight(origin);
  expect(allowed.headers['access-control-allow-origin']).toBe(origin);
  expect(allowed.headers['access-control-allow-methods']).toContain('PATCH');
  expect(allowed.headers['access-control-allow-headers']).toMatch(/Authorization/i);
  const other = 'https://another.example';
  expect((await preflight(other)).headers['access-control-allow-origin']).not.toBe(other);
  await request(app).post('/api/auth/demo').send({ role: 'teacher' }).expect(403);
});
it('limits new sessions and rejects the eleventh login in a minute', async () => {
  const app = createApp(loadEnv({ NODE_ENV: 'test' }));
  const login = () => request(app).post('/api/auth/demo').send({ role: 'student' });
  for (let n = 0; n < 10; n++) await login().expect(200);
  await login().expect(429);
});
it('links the Cloud Run template to Hosting without embedding a private key', () => {
  const service = JSON.parse(read('cloudrun.service.template.json'));
  const target = JSON.parse(read('firebase.json')).hosting.rewrites[0].run;
  expect(service.metadata.name).toBe(target.serviceId);
  const spec = service.spec.template.spec;
  expect(spec.timeoutSeconds).toBe(60);
  const container = spec.containers[0];
  expect(container.env).toContainEqual({ name: 'ENABLE_DEMO_MODE', value: 'false' });
  expect(container.env).toContainEqual({ name: 'FIREBASE_USE_ADC', value: 'true' });
  // Whoever releases must choose. Left as it is, the server refuses to start.
  const mode = container.env.find(({ name }: { name: string }) => name === 'AI_MODE').value;
  expect(() => loadEnv({ AI_MODE: mode })).toThrow();
  expect(container.env).toContainEqual({
    name: 'GEMINI_API_KEY',
    valueFrom: { secretKeyRef: { name: 'vaanipath-gemini', key: '1' } },
  });
  expect(JSON.stringify(service)).not.toContain('FIREBASE_PRIVATE_KEY');
});
it('limits general requests separately from demo creation', async () => {
  const app = createApp(loadEnv({ NODE_ENV: 'test' }));
  for (let i = 0; i < 120; i++) await request(app).get('/api/health').expect(200);
  await request(app).get('/api/health').expect(429);
});
