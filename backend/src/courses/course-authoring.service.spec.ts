import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Actor } from '../auth/auth.service.js';
import { AccessService } from '../auth/access.service.js';
import type { NotifierService } from '../notifications/notifier.service.js';
import type { PrismaService } from '../prisma.service.js';
import { CourseAuthoringService } from './course-authoring.service.js';

const actor = (id: string, roles: string[]): Actor => ({
  id,
  email: `${id}@test.example`,
  displayName: id,
  roles,
  targetBand: null,
  targetExamDate: null,
  status: 'ACTIVE',
});
const teacher = actor('teacher', ['INSTRUCTOR']);
const stranger = actor('stranger', ['INSTRUCTOR']);
const COURSE = '00000000-0000-4000-8000-000000000001';
const CHAPTER = '00000000-0000-4000-8000-000000000002';
const LESSON = '00000000-0000-4000-8000-000000000003';
const PRACTICE = '00000000-0000-4000-8000-000000000004';
type Row = Record<string, any>;

function fixture() {
  const chapters: Row[] = [
    {
      id: CHAPTER,
      courseId: COURSE,
      title: 'Unit 1',
      position: 1,
      status: 'PUBLISHED',
    },
  ];
  const items: Row[] = [
    {
      id: LESSON,
      courseId: COURSE,
      chapterId: CHAPTER,
      kind: 'LESSON',
      title: 'Cohesion',
      position: 1,
      status: 'PUBLISHED',
    },
    {
      id: PRACTICE,
      courseId: COURSE,
      chapterId: CHAPTER,
      kind: 'PRACTICE',
      title: 'Essay',
      position: 2,
      status: 'PUBLISHED',
    },
  ];
  const lessons: Row[] = [{ id: LESSON, summary: 'Old summary' }];
  const materials: Row[] = [
    {
      id: 'm1',
      lessonId: LESSON,
      kind: 'TEXT',
      position: 1,
      contentText: 'Old text',
    },
  ];
  const audits: Row[] = [];
  const announced: Row[] = [];
  const prisma: Row = {
    courseInstructor: {
      findUnique: async ({ where }: { where: Row }) =>
        where.courseId_instructorId.instructorId === teacher.id
          ? { courseId: COURSE }
          : null,
    },
    chapter: {
      findFirst: async ({ where }: { where: Row }) => {
        const c = chapters.find(
          (x) => x.id === where.id && x.courseId === where.courseId,
        );
        return c ? { ...c } : null;
      },
      findMany: async () => chapters.map((c) => ({ ...c })),
      update: async ({ where, data }: { where: Row; data: Row }) =>
        Object.assign(
          chapters.find((c) => c.id === where.id)!,
          data,
        ),
    },
    learningItem: {
      findFirst: async ({ where }: { where: Row }) => {
        const item = items.find(
          (i) => i.id === where.id && i.courseId === where.courseId,
        );
        if (!item) return null;
        const lesson = lessons.find((l) => l.id === item.id);
        return {
          ...item,
          lesson: lesson
            ? {
                ...lesson,
                lessonMaterials: materials.filter(
                  (m) => m.lessonId === lesson.id,
                ),
              }
            : null,
        };
      },
      findMany: async ({ where }: { where: Row }) =>
        items
          .filter((i) =>
            Object.keys(where).every((key) => i[key] === where[key]),
          )
          .sort((a, b) => a.position - b.position),
      update: async ({ where, data }: { where: Row; data: Row }) => ({
        ...Object.assign(
          items.find((i) => i.id === where.id)!,
          data,
        ),
      }),
      create: async ({ data }: { data: Row }) => {
        const id = '00000000-0000-4000-8000-000000000005';
        const { lesson, ...item } = data;
        items.push({ ...item, id });
        lessons.push({ id, summary: lesson.create.summary });
        for (const material of lesson.create.lessonMaterials.create)
          materials.push({ ...material, lessonId: id });
        return { ...item, id };
      },
    },
    lesson: {
      update: async ({ where, data }: { where: Row; data: Row }) =>
        Object.assign(
          lessons.find((l) => l.id === where.id)!,
          data,
        ),
    },
    lessonMaterial: {
      update: async ({ where, data }: { where: Row; data: Row }) =>
        Object.assign(
          materials.find((m) => m.id === where.id)!,
          data,
        ),
      create: async ({ data }: { data: Row }) => materials.push(data),
      createMany: async ({ data }: { data: Row[] }) => materials.push(...data),
      findMany: async ({ where }: { where: Row }) =>
        materials.filter(
          (m) =>
            m.lessonId === where.lessonId &&
            (!where.kind || where.kind.in.includes(m.kind)),
        ),
      deleteMany: async ({ where }: { where: Row }) => {
        const keep = materials.filter(
          (m) =>
            m.lessonId !== where.lessonId || !where.kind.in.includes(m.kind),
        );
        materials.splice(0, materials.length, ...keep);
      },
    },
    auditEvent: {
      create: async ({ data }: { data: Row }) => audits.push(data),
    },
  };
  prisma.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(prisma);
  const notifier = {
    announce: async (notice: Row) => {
      announced.push(notice);
      return 1;
    },
  };
  const db = prisma as unknown as PrismaService;
  const service = new CourseAuthoringService(
    db,
    new AccessService(db),
    notifier as unknown as NotifierService,
  );
  return { service, chapters, items, lessons, materials, audits, announced };
}

describe('Course content editing (A8)', () => {
  it('edits lesson title and text in place with an audit trail', async () => {
    const f = fixture();
    const updated = await f.service.updateItem(
      COURSE,
      LESSON,
      { title: ' Cohesive devices ', summary: '', contentText: 'New text' },
      teacher,
    );
    expect(updated).toMatchObject({
      title: 'Cohesive devices',
      sectionId: CHAPTER,
    });
    expect(f.lessons[0].summary).toBeNull();
    expect(f.materials[0].contentText).toBe('New text');
    expect(f.audits[0]).toMatchObject({
      action: 'LEARNING_ITEM_UPDATED',
      beforeJson: { title: 'Cohesion' },
      afterJson: {
        title: 'Cohesive devices',
        contentChanged: true,
        summaryChanged: true,
      },
    });
  });

  it('hides and re-publishes items without deleting them, announcing on re-publish', async () => {
    const f = fixture();
    await f.service.updateItem(COURSE, PRACTICE, { status: 'HIDDEN' }, teacher);
    expect(f.items[1].status).toBe('HIDDEN');
    expect(f.announced).toEqual([]);
    await f.service.updateItem(
      COURSE,
      PRACTICE,
      { status: 'PUBLISHED' },
      teacher,
    );
    expect(f.announced).toEqual([
      expect.objectContaining({
        key: PRACTICE,
        navigationPath: `/courses/${COURSE}/practices/${PRACTICE}`,
      }),
    ]);
  });

  it('hides a whole chapter and announces its items when it is shown again', async () => {
    const f = fixture();
    await f.service.updateSection(
      COURSE,
      CHAPTER,
      { status: 'HIDDEN', title: 'Unit A' },
      teacher,
    );
    expect(f.chapters[0]).toMatchObject({ status: 'HIDDEN', title: 'Unit A' });
    expect(f.items.every((item) => item.status === 'PUBLISHED')).toBe(true);
    await f.service.updateSection(
      COURSE,
      CHAPTER,
      { status: 'PUBLISHED' },
      teacher,
    );
    expect(f.announced.map((n) => n.key)).toEqual([LESSON, PRACTICE]);
    expect(f.audits.map((a) => a.action)).toEqual([
      'COURSE_SECTION_UPDATED',
      'COURSE_SECTION_UPDATED',
    ]);
  });

  it('creates a lesson with video links stored after the text', async () => {
    const f = fixture();
    await f.service.lesson(
      COURSE,
      {
        title: 'Linking words',
        contentText: 'Read first.',
        position: 3,
        links: ['https://youtu.be/dQw4w9WgXcQ', 'https://example.com/handout'],
      },
      teacher,
    );
    const created = f.materials.filter((m) => m.lessonId !== LESSON);
    expect(created.map((m) => [m.kind, m.position, m.externalUrl])).toEqual([
      ['TEXT', 1, undefined],
      ['URL', 2, 'https://youtu.be/dQw4w9WgXcQ'],
      ['URL', 3, 'https://example.com/handout'],
    ]);
    await expect(
      f.service.lesson(
        COURSE,
        { title: 'x', contentText: 'y', position: 4, links: ['javascript:1'] },
        teacher,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('saves a draft lesson in a chosen place without notifying learners, then publishes it', async () => {
    const f = fixture();
    const draft = await f.service.lesson(
      COURSE,
      {
        title: 'Warm-up',
        contentText: 'Read.',
        status: 'DRAFT',
        sectionId: CHAPTER,
        afterItemId: LESSON,
      },
      teacher,
    );
    expect(draft).toMatchObject({ status: 'DRAFT', position: 2 });
    expect(f.items.find((item) => item.id === PRACTICE)!.position).toBe(3);
    expect(f.announced).toEqual([]);
    await expect(
      f.service.updateItem(COURSE, draft.id, { status: 'HIDDEN' }, teacher),
    ).rejects.toBeInstanceOf(BadRequestException);
    await f.service.updateItem(
      COURSE,
      draft.id,
      { status: 'PUBLISHED' },
      teacher,
    );
    expect(f.announced.map((notice) => notice.key)).toEqual([draft.id]);
  });

  it('reorders a whole section and refuses stale or published-item changes', async () => {
    const f = fixture();
    await f.service.orderItems(
      COURSE,
      { sectionId: CHAPTER, itemIds: [PRACTICE, LESSON] },
      teacher,
    );
    expect(f.items.map((item) => [item.id, item.position])).toEqual([
      [LESSON, 2],
      [PRACTICE, 1],
    ]);
    for (const itemIds of [[LESSON], [LESSON, LESSON]])
      await expect(
        f.service.orderItems(COURSE, { sectionId: CHAPTER, itemIds }, teacher),
      ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      f.service.deleteItem(COURSE, LESSON, teacher),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      f.service.deleteItem(COURSE, LESSON, stranger),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('replaces lesson links in order and keeps the text material', async () => {
    const f = fixture();
    await f.service.updateItem(
      COURSE,
      LESSON,
      { links: ['https://youtu.be/one', 'https://youtu.be/two'] },
      teacher,
    );
    await f.service.updateItem(
      COURSE,
      LESSON,
      { links: ['https://youtu.be/two', 'https://youtu.be/three'] },
      teacher,
    );
    expect(f.materials.map((m) => [m.kind, m.position, m.externalUrl])).toEqual(
      [
        ['TEXT', 1, undefined],
        ['URL', 2, 'https://youtu.be/two'],
        ['URL', 3, 'https://youtu.be/three'],
      ],
    );
    expect(f.materials[0].contentText).toBe('Old text');
    expect(f.audits.at(-1)).toMatchObject({ afterJson: { linkCount: 2 } });
    await f.service.updateItem(COURSE, LESSON, { links: [] }, teacher);
    expect(f.materials.map((m) => m.kind)).toEqual(['TEXT']);
    await expect(
      f.service.updateItem(
        COURSE,
        PRACTICE,
        { links: ['https://youtu.be/x'] },
        teacher,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid edits and other instructors', async () => {
    const f = fixture();
    await expect(
      f.service.updateItem(COURSE, LESSON, { title: 'x' }, stranger),
    ).rejects.toBeInstanceOf(ForbiddenException);
    for (const body of [
      {},
      { status: 'DRAFT' },
      { position: 0 },
      { sectionId: 'nope' },
    ])
      await expect(
        f.service.updateItem(COURSE, LESSON, body, teacher),
      ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.updateItem(
        COURSE,
        PRACTICE,
        { contentText: 'Prompt' },
        teacher,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.updateItem(
        COURSE,
        '00000000-0000-4000-8000-000000000099',
        { title: 'x' },
        teacher,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      f.service.updateSection(COURSE, CHAPTER, {}, teacher),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
