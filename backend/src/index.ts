import cors from 'cors';
import express, { type Express } from 'express';
import { fileURLToPath } from 'node:url';
import { env, type AppConfig } from './config/env.js';
import { initFirebase } from './config/firebase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { requestLimit, sessionLimit, aiGuard } from './middleware/limits.js';
import { errorHandler, sendError } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createDoubtsRouter } from './routes/doubts.js';
import { createHealthRouter } from './routes/health.js';
import { createQuizzesRouter } from './routes/quizzes.js';
import { createSpeechRouter } from './routes/speech.js';
import { createTeacherRouter } from './routes/teacher.js';
import { createTtsRouter } from './routes/tts.js';
import { createDemoStore } from './services/demoStore.js';
import { createFirestoreService } from './services/firestoreService.js';
import { createGeminiService, type GeminiService } from './services/geminiService.js';

export interface AppOverrides {
  geminiService?: GeminiService;
}

export function createApp(config: AppConfig = env, overrides: AppOverrides = {}): Express {
  const app = express();
  const firebase = initFirebase(config);
  const demoStore = createDemoStore();
  const firestoreService = createFirestoreService(firebase.db, demoStore);
  const geminiService = overrides.geminiService ?? createGeminiService(config);
  const requireAuth = createAuthMiddleware({
    config,
    firestoreService,
    firebaseAuth: firebase.auth,
  });

  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
    })
  );
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(requestLimit());
  app.post('/api/auth/demo', sessionLimit());
  app.use(express.json({ limit: '32kb' }));
  const requireAi = aiGuard(requireAuth);

  app.use('/api/health', createHealthRouter(config));
  app.use('/api/auth', createAuthRouter({ config, firestoreService, requireAuth }));
  app.use(
    '/api/doubts',
    createDoubtsRouter({ requireAuth, requireAi, geminiService, firestoreService })
  );
  app.use('/api/speech', createSpeechRouter({ requireAuth: requireAi, geminiService }));
  app.use('/api/tts', createTtsRouter({ requireAuth: requireAi, geminiService }));
  app.use(
    '/api/quizzes',
    createQuizzesRouter({ requireAuth, requireAi, geminiService, firestoreService })
  );
  app.use('/api/teacher', createTeacherRouter({ requireAuth, firestoreService }));

  app.use((_req, res) => sendError(res, 404, 'Route not found'));
  app.use(errorHandler);

  return app;
}

const isEntrypoint = process.argv[1] === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`VaaniPath backend listening on http://localhost:${env.port}`);
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
}
