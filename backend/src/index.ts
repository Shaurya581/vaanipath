import { createNoteReader } from './services/noteReader.js';
import cors from 'cors';
import express, { type Express } from 'express';
import { fileURLToPath } from 'node:url';
import { env, type AppConfig } from './config/env.js';
import { initFirebase } from './config/firebase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { requestLimit, sessionLimit, aiGuard } from './middleware/limits.js';
import { builtWebApp, webApp } from './middleware/webApp.js';
import { errorHandler, sendError } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createDoubtsRouter } from './routes/doubts.js';
import { createHealthRouter } from './routes/health.js';
import { createQuizzesRouter } from './routes/quizzes.js';
import { createSpeechRouter } from './routes/speech.js';
import { createStudySessionsRouter } from './routes/studySessions.js';
import { createTeacherRouter } from './routes/teacher.js';
import { createTtsRouter } from './routes/tts.js';
import { createDemoStore } from './services/demoStore.js';
import { createFirestoreService } from './services/firestoreService.js';
import { createGeminiService, type GeminiService } from './services/geminiService.js';
import { installedVoice } from './services/localVoice.js';
import { createSampleAi, withNaturalVoice, withPreparedSpeech } from './services/sampleAi.js';
import { createStudySessionStore } from './services/studySessionStore.js';
import { createStudyQuestionSolver, type StudyQuestionSolver } from './services/studyQuestionSolver.js';

export interface AppOverrides {
  geminiService?: GeminiService;
  studyQuestionSolver?: StudyQuestionSolver;
  sampleAnswers?: boolean;
  webRoot?: string;
}

export function createApp(config: AppConfig = env, overrides: AppOverrides = {}): Express {
  const app = express();
  const firebase = initFirebase(config);
  const demoStore = createDemoStore();
  const firestoreService = createFirestoreService(firebase.db, demoStore, {
    liveDemoAnalytics: config.aiMode === 'gemini',
  });
  const studySessionStore = createStudySessionStore();
  const geminiService = overrides.geminiService ?? createGeminiService(config);
  const studyQuestionSolver = overrides.studyQuestionSolver ?? createStudyQuestionSolver(config);
  const requireAuth = createAuthMiddleware({
    config,
    firestoreService,
    firebaseAuth: firebase.auth,
  });

  app.set('trust proxy', config.trustProxyHops);
  app.disable('x-powered-by');
  if (overrides.webRoot) app.use(webApp(overrides.webRoot));
  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
    })
  );
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(requestLimit());
  app.post('/api/auth/demo', sessionLimit());
  app.use(express.json({ limit: '32kb' }));
  const requireAi = aiGuard(requireAuth);

  app.use('/api/health', createHealthRouter(config, overrides.sampleAnswers));
  app.use('/api/auth', createAuthRouter({ config, firestoreService, requireAuth }));
  app.use(
    '/api/doubts',
    createDoubtsRouter({
      readNotes: createNoteReader(config),
      requireAuth,
      requireAi,
      geminiService,
      firestoreService,
    })
  );
  app.use(
    '/api/study-sessions',
    createStudySessionsRouter({
      requireAuth,
      requireAi,
      store: studySessionStore,
      studyQuestionSolver,
      firestoreService,
    })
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

// What the server runs. Unless Gemini is chosen, the key is dropped so nothing can reach it.
export function createConfiguredApp(config: AppConfig = env): Express {
  const voice = config.nodeEnv === 'development' ? installedVoice() : null;
  const webRoot = config.nodeEnv === 'production' ? builtWebApp() : undefined;
  if (config.aiMode === 'gemini')
    return createApp(config, {
      webRoot,
      ...(voice && {
        geminiService: withNaturalVoice(createGeminiService(config), voice),
        studyQuestionSolver: withPreparedSpeech(createStudyQuestionSolver(config), voice),
      }),
    });
  const offline = { ...config, geminiApiKey: '', geminiConfigured: false };
  return createApp(offline, { webRoot, ...createSampleAi(createNoteReader(offline), voice) });
}

const isEntrypoint = process.argv[1] === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const app = createConfiguredApp();
  // Hosts reach the container from outside. Elsewhere the server keeps its usual address.
  const host = env.nodeEnv === 'production' ? { host: '0.0.0.0' } : {};
  const server = app.listen({ port: env.port, ...host }, () => {
    console.log(`VaaniPath backend listening on http://localhost:${env.port} (answers: ${env.aiMode})`);
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
}
