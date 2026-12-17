import cors from 'cors';
import express, { type Express } from 'express';
import { fileURLToPath } from 'node:url';
import { env, type AppConfig } from './config/env.js';
import { initFirebase } from './config/firebase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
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

export function createApp(
  config: AppConfig = env,
  overrides: AppOverrides = {}
): Express {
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
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/health', createHealthRouter(config));
  app.use('/api/auth', createAuthRouter({ config, firestoreService, requireAuth }));
  app.use(
    '/api/doubts',
    createDoubtsRouter({ requireAuth, geminiService, firestoreService })
  );
  app.use('/api/speech', createSpeechRouter({ requireAuth, geminiService }));
  app.use('/api/tts', createTtsRouter({ requireAuth, geminiService }));
  app.use(
    '/api/quizzes',
    createQuizzesRouter({ requireAuth, geminiService, firestoreService })
  );
  app.use('/api/teacher', createTeacherRouter({ requireAuth, firestoreService }));

  app.use(errorHandler);

  return app;
}

const isEntrypoint = process.argv[1] === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`VaaniPath backend listening on http://localhost:${env.port}`);
  });
}
