import type { LanguageCode } from '../types';

const LANDING_AUDIO_ASSETS: Record<LanguageCode, string> = {
  en: '/audio/landing-demo/en.wav',
  hi: '/audio/landing-demo/hi.wav',
  hinglish: '/audio/landing-demo/hinglish.wav',
  ta: '/audio/landing-demo/ta.wav',
};

// Add a language here together with its file in public/audio/landing-demo.
const RECORDED: ReadonlySet<LanguageCode> = new Set<LanguageCode>();

export function hasLandingRecording(language: LanguageCode): boolean {
  return RECORDED.has(language);
}

export function landingAudioAsset(language: LanguageCode): string {
  return LANDING_AUDIO_ASSETS[language];
}
