// Must match MAX_LESSON_LINKS in backend/src/courses/lesson-links.ts.
export const MAX_LESSON_LINKS = 10;

// Trimmed, non-empty links in their current order: the value sent to the API.
export function cleanLinks(links: string[]): string[] {
  return links.map((link) => link.trim()).filter(Boolean);
}

export function sameLinks(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((link, i) => link === b[i]);
}
