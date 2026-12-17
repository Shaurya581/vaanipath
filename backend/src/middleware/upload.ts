import multer from 'multer';
import sharp from 'sharp';
import { decodeRecording, MAX_AUDIO_BYTES, recordingFormat } from '../services/decodeRecording.js';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export { MAX_AUDIO_BYTES };
type Upload = Pick<Express.Multer.File, 'buffer' | 'mimetype'>;

function imageMime(mimetype: string) {
  switch (mimetype.toLowerCase()) {
    case 'image/jpg':
    case 'image/jpeg':
      return 'image/jpeg';
    case 'image/png':
      return 'image/png';
  }
}

const pngStart = Buffer.from('89504e470d0a1a0a', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
const jpegStart = Buffer.from('ffd8ff', 'hex');
const jpegEnd = Buffer.from('ffd9', 'hex');

export async function validateImage({ buffer, mimetype }: Upload) {
  const mime = imageMime(mimetype);
  const [start, end] = mime === 'image/png' ? [pngStart, pngEnd] : [jpegStart, jpegEnd];
  const invalid = new HttpError(400, 'Invalid image. Upload a complete JPG, JPEG, or PNG file.');
  if (
    !mime ||
    buffer.length > MAX_IMAGE_BYTES ||
    !buffer.subarray(0, start.length).equals(start) ||
    !buffer.subarray(-end.length).equals(end)
  ) {
    throw invalid;
  }
  try {
    // Decode all scanlines. Metadata alone can be present in a corrupt image.
    await sharp(buffer, { limitInputPixels: 32_000_000, failOn: 'warning' })
      .timeout({ seconds: 5 })
      .greyscale()
      .raw()
      .toBuffer();
  } catch {
    throw invalid;
  }
  return mime;
}

export async function validateAudio({ buffer, mimetype }: Upload) {
  const format = recordingFormat(mimetype);
  const audioBuffer = format ? await decodeRecording(buffer, format) : null;
  if (!audioBuffer) {
    throw new HttpError(
      400,
      'Invalid audio signature or recording. Try a shorter or different recording.'
    );
  }
  return { audioBuffer, mimeType: 'audio/wav' };
}

function singleUpload(
  fileSize: number,
  fields: number,
  accepts: (mime: string) => string | undefined
) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize,
      files: 1,
      fields,
      parts: fields + 1,
      fieldNameSize: 32,
      fieldSize: 4096,
      fieldNestingDepth: 0,
    },
    fileFilter: (_req, file, cb) => {
      if (!accepts(file.mimetype)) {
        cb(new HttpError(400, 'Invalid file type.'));
        return;
      }
      cb(null, true);
    },
  });
}

export const imageUpload = singleUpload(MAX_IMAGE_BYTES, 3, imageMime);
export const audioUpload = singleUpload(MAX_AUDIO_BYTES, 1, recordingFormat);
