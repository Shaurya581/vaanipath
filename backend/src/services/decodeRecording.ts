import { execFile } from 'node:child_process';
import { path as ffmpeg } from '@seankit/ffmpeg';
import { pcmToWav } from './pcmToWav.js';

const sampleRate = 16_000;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const maxPcmBytes = MAX_AUDIO_BYTES - 44; // Leave space for the WAV header.
type Demuxer = 'matroska' | 'mov' | 'mp3' | 'wav' | 'ogg';
const formats = new Map<string, Demuxer>([
  ['audio/webm', 'matroska'],
  ['video/webm', 'matroska'], // Some recorders use this for audio-only WebM.
  ['audio/mp4', 'mov'],
  ['audio/mpeg', 'mp3'],
  ['audio/mp3', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/wave', 'wav'],
  ['audio/x-wav', 'wav'],
  ['audio/ogg', 'ogg'],
]);

export function recordingFormat(mimeType: string) {
  return formats.get(mimeType.split(';')[0].trim().toLowerCase());
}

// Some demuxers skip unrelated or malformed leading data when forced to a format.
function matchesContainer(bytes: Buffer, format: Demuxer) {
  if (bytes.length < 12) return false;
  const header = bytes.toString('latin1', 0, 12);
  switch (format) {
    case 'matroska':
      return bytes.readUInt32BE() === 0x1a45dfa3 && bytes.subarray(0, 256).includes('webm');
    case 'mov':
      return header.slice(4, 8) === 'ftyp' && header.slice(8) !== 'qt  ';
    case 'mp3':
      return header.startsWith('ID3') || (bytes.readUInt16BE() & 0xffe6) === 0xffe2;
    case 'wav':
      return header.startsWith('RIFF') && header.endsWith('WAVE');
    case 'ogg':
      return header.startsWith('OggS');
  }
}

// A single audio stream, no input URLs or file access, no shell or inherited secrets.
// Stop on excess output rather than silently transcribing a partial question.
export async function decodeRecording(input: Buffer, format: Demuxer): Promise<Buffer | null> {
  if (input.length > MAX_AUDIO_BYTES || !matchesContainer(input, format)) return null;
  const executable = ffmpeg;
  if (!executable) throw new Error('Missing recording decoder');
  const args = [
    '-nostdin',
    '-loglevel',
    'error',
    '-xerror',
    '-err_detect',
    'explode',
    '-protocol_whitelist',
    'pipe',
    '-max_streams',
    '1',
    '-threads',
    '1',
    '-codec_whitelist',
    'opus,vorbis,aac,mp3,mp3float,pcm_s16le,pcm_s24le,pcm_s32le,pcm_u8,pcm_f32le',
    '-max_alloc',
    '16777216',
    '-f',
    format,
    '-i',
    'pipe:0',
    '-map',
    '0:a:0',
    '-ar',
    String(sampleRate),
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:1',
  ];
  return new Promise((resolve, reject) => {
    const child = execFile(
      executable,
      args,
      {
        encoding: 'buffer',
        env: {},
        timeout: 5000,
        killSignal: 'SIGKILL',
        maxBuffer: maxPcmBytes,
      },
      (error, pcm, stderr) => {
        // Some demuxers report truncated data only on stderr despite exiting successfully.
        if (error || stderr.length || !pcm.length) return resolve(null);
        resolve(pcmToWav(pcm, sampleRate));
      }
    );
    child.on('error', reject);
    // A rejected stream may close its pipe before the complete upload is written.
    child.stdin?.on('error', () => child.kill('SIGKILL')).end(input);
  });
}
