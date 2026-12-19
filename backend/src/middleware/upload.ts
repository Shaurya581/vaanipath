import multer from 'multer';
import sharp from 'sharp';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { decodeRecording, MAX_AUDIO_BYTES, recordingFormat } from '../services/decodeRecording.js';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_RESOURCE_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;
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

export interface ValidatedResource {
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf' | 'text/plain';
  pageCount: number | null;
  text?: string;
  pageTexts?: string[];
}

export async function validatePdf(buffer: Buffer): Promise<{ pageCount: number; pageTexts: string[] }> {
  const invalid = new HttpError(400, 'Invalid PDF. Upload a readable, complete PDF document.');
  if (
    buffer.length > MAX_RESOURCE_BYTES ||
    !buffer.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
    !buffer.subarray(-2048).includes(Buffer.from('%%EOF'))
  ) {
    throw invalid;
  }
  const task = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    verbosity: 0,
  });
  let document: Awaited<typeof task.promise> | undefined;
  try {
    document = await task.promise;
    if (document.numPages < 1 || document.numPages > MAX_PDF_PAGES) throw invalid;
    const pageTexts: string[] = [];
    let extractedCharacters = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text =
        content.items
          .flatMap((item) => ('str' in item && typeof item.str === 'string' ? [item.str] : []))
          .join(' ');
      extractedCharacters += text.length;
      if (extractedCharacters > 500_000) throw invalid;
      pageTexts.push(text);
      page.cleanup();
    }
    return { pageCount: document.numPages, pageTexts };
  } catch {
    throw invalid;
  } finally {
    await task.destroy();
  }
}

export async function validateResource({ buffer, mimetype }: Upload): Promise<ValidatedResource> {
  if (buffer.length > MAX_RESOURCE_BYTES) {
    throw new HttpError(413, 'Resource exceeds the 8 MB upload limit.');
  }
  if (mimetype === 'application/pdf') {
    const pdf = await validatePdf(buffer);
    return { mimeType: mimetype, pageCount: pdf.pageCount, pageTexts: pdf.pageTexts };
  }
  if (mimetype === 'text/plain') {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new HttpError(400, 'Text notes must be valid UTF-8.');
    }
    if (!text.trim() || text.length > 64_000 || text.includes('\u0000')) {
      throw new HttpError(400, 'Text notes must contain 1–64,000 readable characters.');
    }
    return { mimeType: mimetype, pageCount: null, text };
  }
  const mimeType = await validateImage({ buffer, mimetype });
  return { mimeType, pageCount: null };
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
const resourceMime = (mimetype: string) =>
  ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf', 'text/plain'].includes(mimetype)
    ? mimetype === 'image/jpg' ? 'image/jpeg' : mimetype
    : undefined;
export const resourceUpload = singleUpload(MAX_RESOURCE_BYTES, 0, resourceMime);
