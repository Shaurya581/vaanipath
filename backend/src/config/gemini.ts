import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from './env.js';

const BUSY = 503;
const LIMIT_REACHED = 429;
// Google counts the free daily limit for each model separately.
const BACKUP_MODELS: Partial<Record<string, string>> = {
  'gemini-3.5-flash-lite': 'gemini-3.1-flash-lite',
};
const PAUSES_MS = [500, 1500, 3000, 5000];
// Two passes (photo evidence or transliteration) must fit the 60s client deadline.
const PASS_MS = 25_000;
const WORTH_TRYING_MS = 5_000;

// Gemini often answers "503, high demand" and works a moment later. All tries share one pass.
// When a model's limit is reached (429), the backup model is asked once. That model is not asked
// again: repeats must not use up more of the quota. Nothing else is repeated.
function retryWhenBusy(ai: GoogleGenAI): GoogleGenAI {
  const send = ai.models.generateContent.bind(ai.models);
  ai.models.generateContent = async (request) => {
    const deadline = Date.now() + PASS_MS;
    let timeout = PASS_MS;
    let { model } = request;
    for (let retry = 0; ; ) {
      try {
        return await send({ ...request, model, config: { ...request.config, httpOptions: { timeout } } });
      } catch (error) {
        const status = (error as { status?: number } | null)?.status;
        const backup = BACKUP_MODELS[model];
        if (status === LIMIT_REACHED && backup) {
          timeout = deadline - Date.now();
          if (timeout < WORTH_TRYING_MS) throw error;
          model = backup;
          continue;
        }
        const pause = PAUSES_MS[retry++];
        timeout = deadline - Date.now() - pause;
        if (status !== BUSY || pause === undefined || timeout < WORTH_TRYING_MS) throw error;
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
    }
  };
  return ai;
}

export function createGeminiClient(config: AppConfig): GoogleGenAI | null {
  if (!config.geminiConfigured) {
    return null;
  }
  return retryWhenBusy(new GoogleGenAI({
    apiKey: config.geminiApiKey,
    // TTS speech metadata and speech configuration require v1beta.
    httpOptions: { apiVersion: 'v1beta', timeout: PASS_MS, retryOptions: { attempts: 1 } },
  }));
}
