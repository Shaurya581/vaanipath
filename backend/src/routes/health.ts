import { Router } from 'express';
import { env, type AppConfig } from '../config/env.js';

export function createHealthRouter(config: AppConfig = env, sampleAnswers = false): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.status(200).json({
      ok: true,
      geminiConfigured: config.geminiConfigured,
      firebaseConfigured: config.firebaseConfigured,
      demoModeEnabled: config.demoModeEnabled,
      sampleAnswers,
    });
  });

  return router;
}
