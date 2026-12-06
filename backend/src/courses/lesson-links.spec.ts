import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { MAX_LESSON_LINKS, lessonLinks } from './lesson-links.js';

describe('lessonLinks', () => {
  it('keeps order and normalises http(s) URLs', () => {
    expect(
      lessonLinks([
        ' https://www.youtube.com/watch?v=dQw4w9WgXcQ ',
        'http://example.com',
      ]),
    ).toEqual([
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'http://example.com/',
    ]);
    expect(lessonLinks([])).toEqual([]);
  });
  it('rejects unsafe or malformed links', () => {
    for (const links of [
      'https://example.com',
      ['javascript:alert(1)'],
      ['ftp://example.com/file'],
      ['https://user:secret@example.com'],
      ['not a url'],
      [''],
      [42],
      [`https://example.com/${'a'.repeat(2048)}`],
      Array.from(
        { length: MAX_LESSON_LINKS + 1 },
        (_, i) => `https://example.com/${i}`,
      ),
    ])
      expect(() => lessonLinks(links)).toThrow(BadRequestException);
  });
});
