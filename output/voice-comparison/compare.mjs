// Temporary, isolated audition runner. It never changes the production voice setting.
// Run from backend/ with: node --import tsx ../output/voice-comparison/compare.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../backend/src/config/env.ts';
import { createGeminiClient } from '../../backend/src/config/gemini.ts';
import { speechPart } from '../../backend/src/prompts/textToSpeech.ts';

const voices = ['Kore', 'Achird', 'Sulafat', 'Vindemiatrix'];
const samples = {
  en: 'Hi! Bring your notes, and we’ll work through them together. Take your time; we can pause and revisit anything that feels unclear.',
  hi: 'नमस्ते! अपने नोट्स लाइए, हम उन्हें साथ में समझेंगे। आराम से चलें; जो बात स्पष्ट न हो, उस पर रुककर फिर से बात करेंगे।',
  hinglish: 'Hi! Apne notes le aaiye, hum unhe saath mein samjhenge. Aaram se chalte hain; jo baat unclear ho, us par ruk kar phir se baat karenge.',
  ta: 'வணக்கம்! உங்கள் குறிப்புகளைப் பகிருங்கள்; நாம் அவற்றை ஒன்றாகப் புரிந்துகொள்வோம். நிதானமாகப் பார்ப்போம்; தெளிவில்லாததை நிறுத்தி மீண்டும் விளக்கிக்கொள்வோம்.',
};
const labels = { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', ta: 'Tamil' };
const outputDirectory = new URL('.', import.meta.url);
const outputPath = (name) => new URL(name, outputDirectory);
const generated = new Map();

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function writeIndex(message = '') {
  const sections = Object.entries(samples).map(([language, transcript]) => {
    const cards = voices.map((voice) => {
      const filename = `${voice.toLowerCase()}-${language}.wav`;
      return `<article><h3>${voice}</h3>${generated.has(filename)
        ? `<audio controls preload="metadata" src="./${filename}"></audio>`
        : '<p class="pending">Sample not generated</p>'}</article>`;
    }).join('');
    return `<section><h2>${labels[language]}</h2><p lang="${language}">${escapeHtml(transcript)}</p><div class="voices">${cards}</div></section>`;
  }).join('');
  const status = message ? `<p class="status">${escapeHtml(message)}</p>` : '';
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>VaaniPath voice comparison</title><style>body{font:16px system-ui;max-width:1000px;margin:40px auto;padding:0 20px;color:#17243b}h1{margin-bottom:.3em}section{border-top:1px solid #ccd3dc;padding:24px 0}section>p{max-width:760px;line-height:1.6}.voices{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}article{border:1px solid #d7dde4;border-radius:10px;padding:14px}audio{width:100%}.pending,.status{color:#7b3f00}.status{padding:12px;background:#fff4dd;border-radius:8px}</style><main><h1>Temporary voice comparison</h1><p>Each language section repeats the exact same transcript using four candidate voices. Listen to all candidates before choosing a production voice. Candidate order is kept consistent across languages.</p>${status}${sections}</main></html>`;
  await writeFile(outputPath('index.html'), html);
}

const client = createGeminiClient(env);
if (!client) throw new Error('Gemini is not configured; no voice samples were generated.');
await mkdir(outputDirectory, { recursive: true });
await writeIndex();

try {
  for (const [language, transcript] of Object.entries(samples)) {
    for (const voice of voices) {
      const filename = `${voice.toLowerCase()}-${language}.wav`;
      const response = await client.models.generateContent({
        model: env.geminiTtsModel,
        contents: [speechPart(transcript, language)],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      });
      const candidate = response.candidates?.[0];
      if (candidate?.finishReason !== 'STOP') {
        throw new Error(`${voice}/${language} did not finish completely (${candidate?.finishReason ?? 'no finish reason'}).`);
      }
      const audio = candidate.content?.parts?.find((part) => part.inlineData)?.inlineData;
      if (!audio?.data || audio.mimeType !== 'audio/wav') {
        throw new Error(`${voice}/${language} returned no complete WAV recording.`);
      }
      const wav = Buffer.from(audio.data, 'base64');
      if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
        throw new Error(`${voice}/${language} returned malformed WAV data.`);
      }
      await writeFile(outputPath(filename), wav);
      generated.set(filename, true);
      await writeIndex();
      const rate = wav.readUInt32LE(24);
      const dataBytes = wav.readUInt32LE(40);
      console.log(`${voice}/${language}: ${dataBytes / (rate * 2)}s, ${wav.length} bytes`);
    }
  }
  console.log(`All 16 samples generated. Open ${outputPath('index.html').pathname}`);
} catch (error) {
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : null;
  const safeMessage = status === 429
    ? 'Gemini TTS quota is exhausted (HTTP 429). Some samples may be missing; no voice was selected.'
    : String(error?.message ?? error).slice(0, 300);
  await writeIndex(safeMessage);
  console.error(`Generated ${generated.size}/16 samples. ${safeMessage}`);
  process.exitCode = 1;
}
