import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
  // A key alone never enables Gemini. It must be chosen with AI_MODE=gemini.
  AI_MODE: z.enum(['sample', 'gemini']).default('sample'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_TTS_MODEL: z.string().default('gemini-3.8-flash-tts'),
  GEMINI_TTS_VOICE_EN: z.string().trim().min(1).default('Kore'),
  GEMINI_TTS_VOICE_HI: z.string().trim().min(1).default('Kore'),
  GEMINI_TTS_VOICE_HINGLISH: z.string().trim().min(1).default('Kore'),
  GEMINI_TTS_VOICE_TA: z.string().trim().min(1).default('Kore'),
  FIREBASE_USE_ADC: z.enum(['true', 'false']).default('false'),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  ENABLE_DEMO_MODE: z.enum(['true', 'false']).optional(),
  // How many proxies stand in front of the server. Cloud Run opened directly is 1.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
});

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  frontendOrigin: string;
  aiMode: 'sample' | 'gemini';
  geminiApiKey: string;
  geminiModel: string;
  geminiTtsModel: string;
  ttsVoices: Record<'en' | 'hi' | 'hinglish' | 'ta', string>;
  firebaseProjectId: string;
  firebaseUseAdc: boolean;
  firebaseClientEmail: string;
  firebasePrivateKey: string;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  demoModeEnabled: boolean;
  trustProxyHops: number;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(source);
  const geminiApiKey = parsed.GEMINI_API_KEY.trim();
  const firebaseProjectId = parsed.FIREBASE_PROJECT_ID.trim();
  const firebaseClientEmail = parsed.FIREBASE_CLIENT_EMAIL.trim();
  const firebasePrivateKey = parsed.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n').trim();

  const firebaseUseAdc = parsed.FIREBASE_USE_ADC === 'true';
  if (firebaseUseAdc && (!firebaseProjectId || firebaseClientEmail || firebasePrivateKey)) {
    throw new Error('Firebase ADC needs a project ID and no explicit service account keys');
  }

  // Demo mode is disabled in production by default unless explicitly enabled.
  const demoModeEnabled =
    parsed.ENABLE_DEMO_MODE !== undefined
      ? parsed.ENABLE_DEMO_MODE === 'true'
      : parsed.NODE_ENV !== 'production';

  return {
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    frontendOrigin: parsed.FRONTEND_ORIGIN,
    aiMode: parsed.AI_MODE,
    geminiApiKey,
    geminiModel: parsed.GEMINI_MODEL,
    geminiTtsModel: parsed.GEMINI_TTS_MODEL,
    ttsVoices: {
      en: parsed.GEMINI_TTS_VOICE_EN,
      hi: parsed.GEMINI_TTS_VOICE_HI,
      hinglish: parsed.GEMINI_TTS_VOICE_HINGLISH,
      ta: parsed.GEMINI_TTS_VOICE_TA,
    },
    firebaseUseAdc,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    geminiConfigured: geminiApiKey.length > 0,
    firebaseConfigured:
      firebaseUseAdc ||
      (firebaseProjectId.length > 0 &&
        firebaseClientEmail.length > 0 &&
        firebasePrivateKey.length > 0),
    demoModeEnabled,
    trustProxyHops: parsed.TRUST_PROXY_HOPS,
  };
}

export const env: AppConfig = loadEnv();
