import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { hasLandingRecording, landingAudioAsset } from '../services/landingAudioAssets';

it('maps every supported language to its own controlled homepage audio asset', () => {
  const assets = ['en', 'hi', 'hinglish', 'ta'].map((language) =>
    landingAudioAsset(language as 'en' | 'hi' | 'hinglish' | 'ta'),
  );

  expect(new Set(assets).size).toBe(4);
  expect(assets).toEqual([
    '/audio/landing-demo/en.wav',
    '/audio/landing-demo/hi.wav',
    '/audio/landing-demo/hinglish.wav',
    '/audio/landing-demo/ta.wav',
  ]);
});

it.each(['en', 'hi', 'hinglish', 'ta'] as const)(
  'offers %s playback exactly when its recording ships with the site',
  (language) => {
    expect(hasLandingRecording(language)).toBe(existsSync('public' + landingAudioAsset(language)));
  }
);
