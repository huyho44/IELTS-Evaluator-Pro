import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { renumberItems } from './item-order.js';

type Item = { id: string; chapterId: string | null; position: number };

function fixture(items: Item[]) {
  const updated: string[] = [];
  const tx = {
    chapter: { findMany: async () => [{ id: 'unit-1' }, { id: 'unit-2' }] },
    learningItem: {
      findMany: async () =>
        [...items].sort(
          (a, b) => a.position - b.position || a.id.localeCompare(b.id),
        ),
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { position: number };
      }) => {
        updated.push(where.id);
        items.find((item) => item.id === where.id)!.position = data.position;
      },
    },
  } as unknown as Prisma.TransactionClient;
  const order = () =>
    [...items].sort((a, b) => a.position - b.position).map((item) => item.id);
  return { tx, updated, order };
}

const item = (id: string, chapterId: string | null, position: number) => ({
  id,
  chapterId,
  position,
});

describe('renumberItems', () => {
  it('numbers items section by section with unsectioned items last', async () => {
    const f = fixture([
      item('loose', null, 1),
      item('b', 'unit-2', 5),
      item('a1', 'unit-1', 2),
      item('a2', 'unit-1', 7),
    ]);
    await renumberItems(f.tx, 'course');
    expect(f.order()).toEqual(['a1', 'a2', 'b', 'loose']);
    f.updated.length = 0;
    await renumberItems(f.tx, 'course');
    expect(f.updated).toEqual([]);
  });

  it.each([
    ['last by default', undefined, ['a1', 'a2', 'new', 'b']],
    ['first', null, ['new', 'a1', 'a2', 'b']],
    ['after an item', 'a1', ['a1', 'new', 'a2', 'b']],
  ])('places an item %s in its section', async (_, after, expected) => {
    const f = fixture([
      item('a1', 'unit-1', 1),
      item('a2', 'unit-1', 2),
      item('b', 'unit-2', 3),
      item('new', 'unit-1', 1),
    ]);
    const positions = await renumberItems(f.tx, 'course', {
      itemId: 'new',
      after,
    });
    expect(f.order()).toEqual(expected);
    expect(positions.get('new')).toBe(expected.indexOf('new') + 1);
  });

  it('refuses a neighbour from another section', async () => {
    const f = fixture([item('b', 'unit-2', 1), item('new', 'unit-1', 1)]);
    await expect(
      renumberItems(f.tx, 'course', { itemId: 'new', after: 'b' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
