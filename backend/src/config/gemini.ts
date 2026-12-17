import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from './env.js';

export function createGeminiClient(config: AppConfig): GoogleGenAI | null {
  if (!config.geminiConfigured) {
    return null;
  }
  return new GoogleGenAI({ apiKey: config.geminiApiKey });
}
