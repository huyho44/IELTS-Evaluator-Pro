import { BadRequestException } from '@nestjs/common';

export const MAX_LESSON_LINKS = 10;
const MAX_URL_LENGTH = 2048;

// Validates the optional `links` list of a lesson: video or resource URLs that are
// stored as URL materials after the lesson text, in the order given. Only http(s)
// URLs without embedded credentials are accepted; the result is normalised.
export function lessonLinks(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_LESSON_LINKS)
    throw new BadRequestException(
      `links must be an array of at most ${MAX_LESSON_LINKS} URLs`,
    );
  return value.map((raw, index) => {
    const invalid = new BadRequestException(
      `links[${index}] must be an http(s) URL (maximum ${MAX_URL_LENGTH} characters)`,
    );
    if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_URL_LENGTH)
      throw invalid;
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw invalid;
    }
    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      url.username ||
      url.password
    )
      throw invalid;
    return url.href;
  });
}
