import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pcmToWav } from '../services/pcmToWav.js';
import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { audioUpload, imageUpload, validateImage, validateAudio } from '../middleware/upload.js';

const fixture = (name: string) => readFileSync(new URL('./fixtures/' + name, import.meta.url));

describe('textbook image validation', () => {
  it.each([
    ['image/png', fixture('page.png').subarray(0, 4)],
    ['image/png', fixture('page.png').subarray(0, -12)],
    ['image/png', fixture('page.png').fill(0, 60, 80)],
    ['image/jpeg', fixture('page.jpg').subarray(0, 3)],
    ['image/jpeg', fixture('page.jpg').subarray(0, -2)],
    ['image/jpeg', fixture('page.jpg').fill(0, 160, 250)],
    ['image/jpeg', fixture('page.png')],
    ['image/png', fixture('page.jpg')],
  ] as const)('rejects incomplete or mismatched %s %#', async (mimetype, buffer) => {
    await expect(validateImage({ mimetype, buffer })).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ['image/jpg', 'page.jpg', 'image/jpeg'],
    ['image/jpeg', 'page.jpg', 'image/jpeg'],
    ['image/png', 'page.png', 'image/png'],
  ])('canonicalizes %s', async (mimetype, name, mime) => {
    expect(await validateImage({ mimetype, buffer: fixture(name) })).toBe(mime);
  });
});

describe('recording validation', () => {
  it('accepts a complete 10 MiB 16 kHz mono WAV', async () => {
    const bytes = 10 * 1024 * 1024;
    const buffer = pcmToWav(Buffer.alloc(bytes - 44), 16_000);
    const result = await validateAudio({ mimetype: 'audio/wav', buffer });
    expect(result.audioBuffer.length).toBe(bytes);
  });

  it('rejects a low sample rate recording exceeding the decoded size budget', async () => {
    const buffer = pcmToWav(Buffer.alloc(6 * 1024 * 1024), 8000);
    await expect(validateAudio({ mimetype: 'audio/wav', buffer })).rejects.toMatchObject({
      status: 400,
    });
  });

  it.each([
    ['audio/mp4', 'tone.mp4'],
    ['audio/webm;codecs=opus', 'tone.webm'],
    ['video/webm', 'tone.webm'],
    ['audio/wav', 'tone.wav'],
    ['audio/wave', 'tone.wav'],
    ['audio/x-wav', 'tone.wav'],
    ['audio/ogg', 'tone.ogg'],
    ['audio/mp3', 'tone.mp3'],
    ['audio/mpeg', 'tone.mp3'],
  ])('decodes %s as 16 kHz mono WAV for transcription', async (mimetype, name) => {
    const result = await validateAudio({ mimetype, buffer: fixture(name) });
    expect(result.mimeType).toBe('audio/wav');
    const wav = result.audioBuffer;
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.length).toBeGreaterThan(44);
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  });

  it.each([
    ['audio/webm', fixture('tone.webm').subarray(0, 4)],
    ['audio/webm', fixture('tone.webm').subarray(0, 200)],
    ['audio/webm', fixture('tone.webm').subarray(0, -20)],
    ['audio/mp4', fixture('tone.mp4').subarray(0, 32)],
    ['audio/mp4', fixture('tone.mp4').fill(0, 4, 8)],
    ['audio/mp3', fixture('tone.mp3').fill(0, 0, 4)],
    ['audio/wav', fixture('tone.wav').subarray(0, 44)],
    ['audio/ogg', fixture('tone.ogg').subarray(0, 4)],
    ['audio/mp3', fixture('tone.mp3').subarray(0, 4)],
    ['audio/ogg', fixture('tone.wav')],
    ['audio/mp4', fixture('tone.webm')],
    ['audio/webm', fixture('tone.mp4')],
  ] as const)('rejects incomplete or mismatched %s %#', async (mimetype, buffer) => {
    await expect(validateAudio({ mimetype, buffer })).rejects.toMatchObject({ status: 400 });
  });
});

async function multipart(kind: 'image' | 'audio', bytes: number, fields: string[]) {
  const form = new FormData();
  for (const field of fields) form.append(field, 'en');
  const type = kind === 'image' ? 'image/png' : 'audio/wav';
  form.append(kind, new Blob([new Uint8Array(bytes)], { type }), 'upload');
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  const req = Object.assign(Readable.from([body]), {
    headers: {
      'content-type': encoded.headers.get('content-type'),
      'content-length': String(body.length),
    },
  }) as Request;
  const upload = kind === 'image' ? imageUpload : audioUpload;
  return new Promise<number | undefined>((resolve, reject) => {
    upload.single(kind)(req, {} as Response, (err) =>
      err ? reject(err) : resolve(req.file?.size)
    );
  });
}

describe('multipart limits', () => {
  it.each([
    ['image', 8],
    ['audio', 10],
  ] as const)('allows the exact %s limit only', async (kind, mb) => {
    const bytes = mb * 1024 * 1024;
    const fields = kind === 'image' ? ['language', 'questionText', 'chapterId'] : ['language'];
    await expect(multipart(kind, bytes, fields)).resolves.toBe(bytes);
    await expect(multipart(kind, bytes + 1, fields)).rejects.toMatchObject({
      code: 'LIMIT_FILE_SIZE',
    });
    await expect(multipart(kind, 1, [...fields, 'extra'])).rejects.toBeDefined();
  });

  it('rejects nested fields', async () => {
    await expect(multipart('audio', 1, ['language[5]'])).rejects.toMatchObject({
      code: 'LIMIT_FIELD_NESTING',
    });
  });
});
