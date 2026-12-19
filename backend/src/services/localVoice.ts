// A natural voice that runs on this computer. `npm run voice:setup` installs it; nothing is sent online.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { LanguageCode } from '../types/api.js';
import { spokenHinglish } from './hinglishSpeech.js';
import { pcmToWav } from './pcmToWav.js';

export interface LocalVoice {
  /** Starts making the audio early, so that it is ready when the student presses Play. */
  prepare(text: string, language: LanguageCode): void;
  speak(text: string, language: LanguageCode): Promise<Buffer>;
  close(): void;
}
interface Helper {
  file: string;
  args: string[];
}

const SAMPLE_RATE = 24_000;
const PAUSE = Buffer.alloc(SAMPLE_RATE * 0.35 * 2);
const SENTENCES_PER_REQUEST = 4;
const MAX_REMEMBERED = 150;
// The browser gives up after 60 seconds, so answer before that. The audio still finishes for a retry.
const PATIENCE_MS = 50_000;
const STUCK_MS = 180_000;
// The model holds a few gigabytes, so do not keep it loaded when nobody is listening.
const IDLE_MS = 5 * 60_000;

const Reply = z.object({
  id: z.number(),
  audio: z.array(z.string()).optional(),
  error: z.string().optional(),
});

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const HOME = path('../../node_modules/.cache/vaanipath/voice');

export function installedVoice(): LocalVoice | null {
  if (!existsSync(`${HOME}/models/ready`)) return null;
  return createLocalVoice({
    file: `${HOME}/env/bin/python`,
    args: [path('../../voice/speak.py'), `${HOME}/models`],
  });
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।॥…])\s+|\s*\n\s*/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
}

export function createLocalVoice({ file, args }: Helper, idleMs = IDLE_MS): LocalVoice {
  let child: ChildProcessWithoutNullStreams | null = null;
  let lastId = 0;
  let idle: NodeJS.Timeout | undefined;
  const waiting = new Map<number, { done: (audio: Buffer[]) => void; fail: (error: Error) => void }>();
  // Kept in memory only: a student's notes must not stay on disk as audio.
  const remembered = new Map<string, Promise<Buffer>>();

  function stopWhenIdle() {
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (waiting.size) return stopWhenIdle();
      // Let go of it first, so a request made while it shuts down starts a new helper.
      const finished = child;
      child = null;
      finished?.kill();
    }, idleMs);
    idle.unref();
  }

  function start() {
    stopWhenIdle();
    if (child) return child;
    const started = spawn(file, args, { env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME } });
    child = started;
    const stopped = () => {
      if (child !== started) return;
      child = null;
      for (const { fail } of waiting.values()) fail(new Error('The local voice stopped'));
      waiting.clear();
    };
    started.on('error', stopped);
    started.on('exit', stopped);
    started.stdin.on('error', () => {});
    started.stderr.resume();
    createInterface({ input: started.stdout }).on('line', (line) => {
      let reply;
      try {
        reply = Reply.parse(JSON.parse(line));
      } catch {
        return;
      }
      const request = waiting.get(reply.id);
      waiting.delete(reply.id);
      stopWhenIdle();
      if (reply.audio) request?.done(reply.audio.map((pcm) => Buffer.from(pcm, 'base64')));
      else request?.fail(new Error(`The local voice failed: ${reply.error}`));
    });
    return started;
  }

  function request(sentences: string[], language: LanguageCode): Promise<Buffer[]> {
    const id = ++lastId;
    return new Promise<Buffer[]>((resolve, reject) => {
      const stuck = setTimeout(() => child?.kill('SIGKILL'), STUCK_MS);
      stuck.unref();
      waiting.set(id, {
        done: (audio) => {
          clearTimeout(stuck);
          resolve(audio);
        },
        fail: (error) => {
          clearTimeout(stuck);
          reject(error);
        },
      });
      start().stdin.write(JSON.stringify({ id, sentences, language }) + '\n');
    });
  }

  function recordings(text: string, language: LanguageCode): Promise<Buffer>[] {
    const key = (sentence: string) => `${language}\n${sentence}`;
    const sentences = splitSentences(text);
    const unmade = [...new Set(sentences)].filter((sentence) => !remembered.has(key(sentence)));
    for (let i = 0; i < unmade.length; i += SENTENCES_PER_REQUEST) {
      const group = unmade.slice(i, i + SENTENCES_PER_REQUEST);
      const made = request(
        language === 'hinglish' ? group.map((sentence) => spokenHinglish(sentence)) : group,
        language
      );
      group.forEach((sentence, at) => {
        const recording = made.then((audio) => {
          if (!audio[at]?.length) throw new Error('The local voice returned no audio');
          return audio[at];
        });
        remembered.set(key(sentence), recording);
        recording.catch(() => remembered.delete(key(sentence)));
      });
    }
    const wanted = sentences.map((sentence) => remembered.get(key(sentence))!);
    for (const oldest of remembered.keys()) {
      if (remembered.size <= MAX_REMEMBERED) break;
      remembered.delete(oldest);
    }
    return wanted;
  }

  return {
    prepare(text, language) {
      start();
      for (const recording of recordings(text, language)) recording.catch(() => {});
    },
    async speak(text, language) {
      const wanted = Promise.all(recordings(text, language));
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The local voice is taking too long')), PATIENCE_MS);
      });
      try {
        const audio = await Promise.race([wanted, late]);
        if (!audio.length) throw new Error('Nothing to speak');
        return pcmToWav(
          Buffer.concat(audio.flatMap((pcm, i) => (i ? [PAUSE, pcm] : [pcm]))),
          SAMPLE_RATE
        );
      } finally {
        clearTimeout(timer);
      }
    },
    close() {
      child?.kill();
    },
  };
}
