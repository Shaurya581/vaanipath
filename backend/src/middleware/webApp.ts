import { existsSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';

// The container holds the built browser app next to the server.
export function builtWebApp(): string | undefined {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../frontend/dist');
  return existsSync(join(root, 'index.html')) ? root : undefined;
}

// Serves the browser app for every address outside /api, so one link opens everything.
export function webApp(root: string): Router {
  const router = Router();
  router.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next('router');
    // The same headers as firebase.json.
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'microphone=(self), camera=(self)',
    });
    next();
  });
  // Vite puts a content hash in every name under /assets.
  router.use(
    '/assets',
    express.static(join(root, 'assets'), { index: false, immutable: true, maxAge: '1y' })
  );
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-cache');
    next();
  });
  router.use(express.static(root, { index: false, redirect: false, cacheControl: false }));
  router.get('*', (req, res, next) => {
    if (extname(req.path)) return next();
    res.sendFile('index.html', { root, cacheControl: false });
  });
  return router;
}
