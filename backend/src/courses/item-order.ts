import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { uuid } from '../auth/validation.js';

// Where an item goes inside its section: undefined = at the end, null = first,
// otherwise right after that item.
export type AfterItem = string | null | undefined;

export function afterItem(value: unknown): AfterItem {
  return value === undefined || value === null
    ? value
    : uuid(value, 'afterItemId');
}

// Numbers every item of a course 1..n in the order learners see it: sections by
// position, items without a section last. `place` first moves one item inside
// its section. Returns the new position of every item.
export async function renumberItems(
  tx: Prisma.TransactionClient,
  courseId: string,
  place?: { itemId: string; after: AfterItem },
): Promise<Map<string, number>> {
  const sections = await tx.chapter.findMany({
    where: { courseId },
    orderBy: { position: 'asc' },
    select: { id: true },
  });
  const items = await tx.learningItem.findMany({
    where: { courseId },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, chapterId: true, position: true },
  });
  const ordered = [...sections.map((s) => s.id), null].flatMap((sectionId) => {
    const group = items.filter((item) => item.chapterId === sectionId);
    const moved = place && group.find((item) => item.id === place.itemId);
    if (!moved) return group;
    const rest = group.filter((item) => item !== moved);
    if (place.after === undefined) return [...rest, moved];
    const index =
      place.after === null
        ? 0
        : rest.findIndex((item) => item.id === place.after) + 1;
    if (place.after !== null && index === 0)
      throw new BadRequestException(
        'afterItemId must be another item in the same section',
      );
    return [...rest.slice(0, index), moved, ...rest.slice(index)];
  });
  const positions = new Map<string, number>();
  for (const [index, item] of ordered.entries()) {
    positions.set(item.id, index + 1);
    if (item.position !== index + 1)
      await tx.learningItem.update({
        where: { id: item.id },
        data: { position: index + 1 },
      });
  }
  return positions;
}
