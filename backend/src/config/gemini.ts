import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from './env.js';

export function createGeminiClient(config: AppConfig): GoogleGenAI | null {
  if (!config.geminiConfigured) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: config.geminiApiKey,
    // TTS speech metadata and speech configuration require v1beta.
    // Two passes (photo evidence or transliteration) must fit the 60s client deadline.
    httpOptions: { apiVersion: 'v1beta', timeout: 25_000, retryOptions: { attempts: 1 } },
  });
}
