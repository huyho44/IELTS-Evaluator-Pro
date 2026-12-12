import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  detectMimeType,
  fileName,
  lessonFileIds,
  withFileSize,
} from './file-types.js';

const bytes = (...values: (string | number[])[]) =>
  Buffer.concat(
    values.map((value) =>
      typeof value === 'string'
        ? Buffer.from(value, 'latin1')
        : Buffer.from(value),
    ),
  );

describe('uploaded file types', () => {
  it.each([
    ['PDF', bytes('%PDF-1.7\n'), 'application/pdf'],
    ['MP3 with tags', bytes('ID3', [4, 0]), 'audio/mpeg'],
    ['bare MP3', bytes([0xff, 0xfb, 0x90, 0]), 'audio/mpeg'],
    ['M4A', bytes([0, 0, 0, 32], 'ftypM4A '), 'audio/mp4'],
    ['WAV', bytes('RIFF', [0, 0, 0, 0], 'WAVEfmt '), 'audio/wav'],
    ['OGG', bytes('OggS', [0]), 'audio/ogg'],
    ['HTML', bytes('<script>alert(1)</script>'), null],
    ['SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg">'), null],
    ['JPEG', bytes([0xff, 0xd8, 0xff, 0xe0]), null],
    ['empty', bytes(), null],
  ])('detects %s from its content', (_, data, expected) => {
    expect(detectMimeType(data)).toBe(expected);
  });

  it('keeps a readable name without paths or control characters', () => {
    expect(fileName('C:\\tmp\\Đề nghe 1.pdf')).toBe('Đề nghe 1.pdf');
    expect(fileName('../../etc/pass\r\nwd')).toBe('passwd');
    expect(fileName('')).toBe('file');
  });

  it('validates lesson file lists', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(lessonFileIds([id])).toEqual([id]);
    for (const value of ['x', ['x'], [id, id], Array(11).fill(id)])
      expect(() => lessonFileIds(value)).toThrow(BadRequestException);
  });

  it('returns sizes that JSON can represent', () => {
    expect(withFileSize({ fileAsset: { byteSize: 12n } })).toEqual({
      fileAsset: { byteSize: 12 },
    });
    expect(withFileSize({ fileAsset: null })).toEqual({ fileAsset: null });
  });
});
