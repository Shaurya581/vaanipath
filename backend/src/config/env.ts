import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GEMINI_TTS_MODEL: z.string().default('gemini-2.5-flash-preview-tts'),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  ENABLE_DEMO_MODE: z.enum(['true', 'false']).optional(),
});

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  frontendOrigin: string;
  geminiApiKey: string;
  geminiModel: string;
  geminiTtsModel: string;
  firebaseProjectId: string;
  firebaseClientEmail: string;
  firebasePrivateKey: string;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  demoModeEnabled: boolean;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(source);
  const geminiApiKey = parsed.GEMINI_API_KEY.trim();
  const firebaseProjectId = parsed.FIREBASE_PROJECT_ID.trim();
  const firebaseClientEmail = parsed.FIREBASE_CLIENT_EMAIL.trim();
  const firebasePrivateKey = parsed.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n').trim();

  // Demo mode is disabled in production by default unless explicitly enabled.
  const demoModeEnabled =
    parsed.ENABLE_DEMO_MODE !== undefined
      ? parsed.ENABLE_DEMO_MODE === 'true'
      : parsed.NODE_ENV !== 'production';

  return {
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    frontendOrigin: parsed.FRONTEND_ORIGIN,
    geminiApiKey,
    geminiModel: parsed.GEMINI_MODEL,
    geminiTtsModel: parsed.GEMINI_TTS_MODEL,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    geminiConfigured: geminiApiKey.length > 0,
    firebaseConfigured:
      firebaseProjectId.length > 0 &&
      firebaseClientEmail.length > 0 &&
      firebasePrivateKey.length > 0,
    demoModeEnabled,
  };
}

export const env: AppConfig = loadEnv();
