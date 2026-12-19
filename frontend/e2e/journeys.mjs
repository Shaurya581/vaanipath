// Local production builds, real Chromium media and API handlers, offline Gemini HTTP fixtures.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../../backend/dist/index.js';
import { loadEnv } from '../../backend/dist/config/env.js';
const express = createRequire(new URL('../../backend/package.json', import.meta.url))('express');
const tone = readFileSync('../backend/src/__tests__/fixtures/tone.wav').toString('base64');
const evidence = 'Leaves are the food factories of plants.';
const fixtures = {
  en: ['How do leaves make food', 'Leaves use sunlight to make food.', 'Chlorophyll'],
  hi: ['पत्तियाँ भोजन कैसे बनाती हैं', 'पत्तियाँ सूर्य के प्रकाश का उपयोग करती हैं।', 'क्लोरोफिल'],
  hinglish: ['Leaves food kaise banati hain', 'Leaves sunlight use karti hain.', 'Chlorophyll'],
  ta: ['இலைகள் எப்படி உணவு தயாரிக்கின்றன', 'இலைகள் சூரிய ஒளியைப் பயன்படுத்துகின்றன.', 'பச்சையம்'],
};
function offlineGemini(language) {
  const [transcript, answer, topic] = fixtures[language];
  const languageInstruction = { en: 'English', hi: 'हिंदी', hinglish: 'Hinglish', ta: 'தமிழில்' }[language];
  const summaries = {
    en: 'This material explains how plants use light.',
    hi: 'यह सामग्री बताती है कि पौधे प्रकाश का उपयोग कैसे करते हैं।',
    hinglish: 'Yeh material batata hai ki plants light ka use kaise karte hain.',
    ta: 'இந்த உள்ளடக்கம் தாவரங்கள் ஒளியை எவ்வாறு பயன்படுத்துகின்றன என்பதை விளக்குகிறது.',
  };
  const calls = [];
  const expected = { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', ta: 'Tamil' }[language];
  function verifyLanguage(text) {
    assert.equal(text.match(/English|Hindi|Hinglish|Tamil/)?.[0], expected);
  }
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    const body = JSON.parse(init.body);
    const [prompt, media] = body.contents[0].parts;
    let output;
    if (prompt.text.startsWith('Summarize the selected educational resources')) {
      assert(prompt.text.includes(languageInstruction));
      calls.push('summary');
      output = { summary: summaries[language], subject: 'Biology', topic: 'Photosynthesis' };
    } else if (media?.inlineData.mimeType === 'audio/wav') {
      verifyLanguage(prompt.text);
      calls.push('STT');
      assert(Buffer.from(media.inlineData.data, 'base64').length > 44);
      output = transcript;
    } else if (media?.inlineData.mimeType === 'image/png') {
      if (prompt.text.startsWith('Independently')) {
        calls.push('verify');
        output = { verified: true, observedQuote: evidence, pageNumber: null };
      } else if (prompt.text.includes('Student question:')) {
        assert(prompt.text.includes(languageInstruction));
        calls.push('study');
        assert(prompt.text.includes(transcript + '?'));
        const resourceId = prompt.text.match(/"resourceId":"([^"]+)"/)?.[1];
        assert(resourceId);
        output = {
          directAnswer: answer,
          stepByStepExplanation: [answer],
          importantConcepts: [topic],
          evidenceStatus: 'supported',
          sourceResourceId: resourceId,
          evidenceQuote: evidence,
          pageNumber: null,
          section: null,
          outsideMaterialExplanation: null,
        };
      } else {
        verifyLanguage(prompt.text.split('Language rule: ')[1]);
        calls.push('photo');
        assert(prompt.text.includes(transcript + '?'));
        output = {
          directAnswer: answer,
          stepByStepExplanation: [answer],
          importantConcepts: [topic],
          textbookReference: null,
          chapterEvidence: null,
          imageEvidence: evidence,
          isAvailableInText: true,
        };
      }
    } else if (prompt.speechMetadata) {
      verifyLanguage(prompt.speechMetadata.style);
      calls.push('TTS');
      assert(prompt.text.includes(answer));
    } else {
      verifyLanguage(prompt.text);
      calls.push('quiz');
      assert(prompt.text.includes(transcript + '?'));
      output = {
        questions: [0, 1, 2].map((i) => ({
          id: String(i),
          question: transcript + '? ' + i,
          options: [topic, 'CO₂', 'O₂', 'H₂O'],
          correctIndex: i,
          explanation: answer,
          chapterEvidence: answer,
        })),
      };
    }
    const part = output
      ? { text: typeof output === 'string' ? output : JSON.stringify(output) }
      : { inlineData: { data: tone, mimeType: 'audio/wav' } };
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [part] } }],
    });
  };
  return calls;
}

async function run(browser, language, width) {
  const d = JSON.parse(readFileSync('src/i18n/' + language + '.json', 'utf8'));
  const [transcript, answer] = fixtures[language];
  const calls = offlineGemini(language);
  const app = express();
  const api = createApp(
    loadEnv({ NODE_ENV: 'production', ENABLE_DEMO_MODE: 'true', GEMINI_API_KEY: 'offline-fixture' })
  );
  app.use((req, res, next) => (req.path.startsWith('/api/') ? api(req, res, next) : next()));
  app.use(express.static('dist'));
  app.get('*', (_, res) => res.sendFile(resolve('dist/index.html')));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  const click = (label) => page.getByText(label, { exact: true }).click();
  const layout = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false
    );
  const go = async (path) => {
    await page.goto(base + path);
    await page.locator('main h1').waitFor();
  };
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (res) => {
    if (res.url().startsWith(base + '/api/') && !res.ok()) errors.push(res.status());
  });
  try {
    await page.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(base + '/')
        ? route.continue()
        : route.abort()
    );
    await page.addInitScript((lang) => {
      localStorage.setItem('vaanipath_language', lang);
      window.demoSpeechUtterances = [];
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          paused: false,
          getVoices: () => [],
          speak: (utterance) => {
            window.demoSpeechUtterances.push({ text: utterance.text, lang: utterance.lang });
            setTimeout(() => {
              utterance.onend?.();
            }, 0);
          },
          pause() {},
          resume() {},
          cancel() {},
        },
      });
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const dest = ctx.createMediaStreamDestination();
        osc.connect(dest);
        osc.start();
        await ctx.resume();
        return dest.stream;
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener(
          'ended',
          () => {
            if (this.currentTime > 0) window.played = true;
          },
          { once: true }
        );
        return play.call(this);
      };
    }, language);
    await go('/');
    await page.getByText(d.landing.explanation, { exact: true }).waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /NCERT|Class 7|कक्षा 7|வகுப்பு 7/);
    assert.doesNotMatch(
      await page.locator('main').innerText(),
      /Photosynthesis|प्रकाश संश्लेषण|ஒளிச்சேர்க்கை/i,
    );
    // The homepage plays a shipped recording. It never falls back to a device voice.
    const demoPlay = page.locator('#lesson').getByRole('button');
    if (existsSync('dist/audio/landing-demo/' + language + '.wav')) {
      await demoPlay.click();
      await page.waitForFunction(() => window.played, undefined, { timeout: 60_000 });
      await page.evaluate(() => { window.played = false; });
    } else {
      assert.equal(await demoPlay.isDisabled(), true);
      await page.getByText(d.landing.audioUnavailable, { exact: true }).waitFor();
    }
    assert.deepEqual(await page.evaluate(() => window.demoSpeechUtterances), []);
    await go('/auth');
    assert.equal((await page.evaluate(async () => (await fetch('/api/health')).json())).ok, true);
    await click(d.auth.demoStudent);
    await page.getByText(d.dashboard.noRecent).waitFor();
    await layout();
    await click(d.dashboard.askDoubt);
    const png = await page.evaluate((line) => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 200;
      const c = canvas.getContext('2d');
      c.fillStyle = 'white';
      c.fillRect(0, 0, 800, 200);
      c.fillStyle = 'black';
      c.font = '24px serif';
      c.fillText(line, 32, 80);
      return canvas.toDataURL().split(',')[1];
    }, evidence);
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({
        name: 'page.png',
        mimeType: 'image/png',
        buffer: Buffer.from(png, 'base64'),
      });
    await page.locator('main img').waitFor();
    await click(d.doubtSolver.micStart);
    await page.getByText(d.doubtSolver.micStop).waitFor();
    await page.waitForTimeout(1250);
    await click(d.doubtSolver.micStop);
    const preview = page.getByLabel(d.mic.preview);
    await preview.waitFor();
    await preview.evaluate((audio) => audio.play());
    await page.waitForFunction(() => window.played);
    assert.deepEqual(calls, ['summary']);
    await page.evaluate(()=>{ window.played=false; });
    await layout();
    await click(d.mic.send);
    await page.waitForFunction(
      (value) => document.querySelector('#question')?.value === value,
      transcript
    );
    await page.locator('#question').fill(transcript + '?');
    await layout();
    await click(d.doubtSolver.submitBtn);
    await page.getByText(answer, { exact: true }).first().waitFor();
    await layout();
    await click(d.answer.play);
    await page.waitForFunction(() => window.played);
    const generated = page.waitForResponse((r) => r.url().endsWith('/api/quizzes/generate'));
    await click(d.answer.quizCta);
    const publicQuiz = await (await generated).json();
    assert.equal(publicQuiz.language, language);
    for (const question of publicQuiz.questions)
      assert.deepEqual(Object.keys(question).sort(), ['id', 'options', 'question']);
    await page.locator('fieldset').first().waitFor();
    assert.equal(await page.getByRole('radio').count(), 12);
    await layout();
    for (const i of [0, 5, 8]) await page.locator('fieldset label').nth(i).click();
    await click(d.quiz.submitBtn);
    await page.getByText(d.quiz.scoreTitle).waitFor();
    await page.getByText('2 / 3', { exact: true }).waitFor();
    await layout();
    assert.deepEqual(calls, ['summary', 'STT', 'study', 'verify', 'TTS', 'quiz']);
    await page.reload();
    await page.getByText(d.quiz.missing).waitFor();
    await go('/teacher');
    await page.waitForURL('**/dashboard');
    await page.getByText(transcript + '?', { exact: true }).waitFor();
    if (width < 1024) await page.locator('header button[aria-expanded]').click();
    await page.getByRole('button', { name: d.nav.logout, exact: true }).click();
    await page.waitForURL(base + '/');
    await go('/auth');
    await click(d.auth.demoTeacher);
    await page.getByText(d.teacher.title, { exact: true }).waitFor();
    await page.locator('main time').first().waitFor();
    assert.equal(await page.locator('main time').count(), 4);
    assert(!(await page.locator('main').innerText()).includes(transcript + '?'));
    await layout();
    assert.deepEqual(errors, []);
    console.log(
      language,
      width,
      'homepage demo, student, playback, quiz, reload, authorization and teacher passed'
    );
  } finally {
    await page.close();
    server.close();
  }
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [375, 1440])
    for (const lang of Object.keys(fixtures)) await run(browser, lang, width);
} finally {
  await browser.close();
}
