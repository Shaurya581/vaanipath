import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from './env.js';

const BUSY = 503;
const PAUSES_MS = [500, 1500, 3000, 5000];
// Two passes (photo evidence or transliteration) must fit the 60s client deadline.
const PASS_MS = 25_000;
const WORTH_TRYING_MS = 5_000;

// Gemini often answers "503, high demand" and works a moment later. All tries share one pass.
// Nothing else is repeated: quota errors (429) must not use up more of the quota.
function retryWhenBusy(ai: GoogleGenAI): GoogleGenAI {
  const send = ai.models.generateContent.bind(ai.models);
  ai.models.generateContent = async (request) => {
    const deadline = Date.now() + PASS_MS;
    let timeout = PASS_MS;
    for (let retry = 0; ; retry++) {
      try {
        return await send({ ...request, config: { ...request.config, httpOptions: { timeout } } });
      } catch (error) {
        const pause = PAUSES_MS[retry];
        timeout = deadline - Date.now() - pause;
        const busy = (error as { status?: number } | null)?.status === BUSY;
        if (!busy || pause === undefined || timeout < WORTH_TRYING_MS) throw error;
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
