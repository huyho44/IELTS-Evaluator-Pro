import { BadRequestException } from '@nestjs/common';
import { uuid } from '../auth/validation.js';

// Must match MAX_FILE_BYTES in frontend/src/lib/api/files.ts; the web server
// limit in frontend/nginx.conf is slightly higher.
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_LESSON_FILES = 10;
export const PDF = 'application/pdf';

// Detects an allowed type from the content. The name and type sent by the
// browser are never trusted.
export function detectMimeType(data: Buffer): string | null {
  const ascii = (start: number, end: number) =>
    data.toString('latin1', start, end);
  if (ascii(0, 5) === '%PDF-') return PDF;
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(4, 8) === 'ftyp') return 'audio/mp4';
  // MP3: an ID3 tag, or an MPEG frame header with layer III.
  if (
    ascii(0, 3) === 'ID3' ||
    (data.length > 2 && data[0] === 0xff && (data[1] & 0xe6) === 0xe2)
  )
    return 'audio/mpeg';
  return null;
}

// Display name of an upload: no path, no control characters, limited length.
export function fileName(value: string): string {
  const name = (value.split(/[\\/]/).pop() ?? '')
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(-200);
  return name || 'file';
}

// Validates the optional `fileIds` list of a lesson (uploaded PDFs, in order).
export function lessonFileIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_LESSON_FILES)
    throw new BadRequestException(
      `fileIds must be an array of at most ${MAX_LESSON_FILES} files`,
    );
  const ids = value.map((id) => uuid(id, 'fileIds'));
  if (new Set(ids).size !== ids.length)
    throw new BadRequestException('fileIds must not repeat a file');
  return ids;
}

export const fileSummary = {
  id: true,
  originalName: true,
  mimeType: true,
  byteSize: true,
} as const;

// byteSize is a BigInt in the database, which JSON cannot represent.
export function withFileSize<
  T extends { fileAsset: { byteSize: bigint } | null },
>(material: T) {
  const { fileAsset } = material;
  return {
    ...material,
    fileAsset: fileAsset && {
      ...fileAsset,
      byteSize: Number(fileAsset.byteSize),
    },
  };
}
