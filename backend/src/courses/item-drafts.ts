import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

// Status of newly authored content. Drafts are invisible to learners, send no
// notification and can be deleted; API clients that omit it publish directly.
export function creationStatus(value: unknown): 'DRAFT' | 'PUBLISHED' {
  if (value === undefined) return 'PUBLISHED';
  if (value !== 'DRAFT' && value !== 'PUBLISHED')
    throw new BadRequestException('status must be DRAFT or PUBLISHED');
  return value;
}

// Publishes the version, answer key and questions of a draft practice.
export async function publishPractice(
  tx: Prisma.TransactionClient,
  activityId: string,
  now = new Date(),
) {
  const data = { publishedAt: now };
  await tx.questionVersion.updateMany({
    where: {
      publishedAt: null,
      assessmentItems: { some: { activityVersion: { activityId } } },
    },
    data,
  });
  await tx.answerKeyVersion.updateMany({
    where: { publishedAt: null, activityVersion: { activityId } },
    data,
  });
  await tx.activityVersion.updateMany({
    where: { publishedAt: null, activityId },
    data,
  });
}

// Uploaded files used by a lesson or practice.
export async function itemFileIds(
  tx: Prisma.TransactionClient,
  itemId: string,
) {
  const files = await tx.fileAsset.findMany({
    where: {
      OR: [
        { lessonMaterials: { some: { lessonId: itemId } } },
        {
          questionVersions: {
            some: {
              assessmentItems: {
                some: { activityVersion: { activityId: itemId } },
              },
            },
          },
        },
      ],
    },
    select: { id: true },
  });
  return files.map((file) => file.id);
}

// Deletes a draft lesson or practice with everything that belongs to it.
// Foreign keys are RESTRICT, so anything unexpected (attempts, discussions)
// aborts the transaction instead of being removed.
export async function deleteDraftItem(
  tx: Prisma.TransactionClient,
  item: { id: string; kind: string },
) {
  const { id } = item;
  if (item.kind === 'LESSON') {
    await tx.lessonMaterial.deleteMany({ where: { lessonId: id } });
    await tx.lesson.delete({ where: { id } });
  } else {
    if (await tx.assignment.count({ where: { activityId: id } }))
      throw new ConflictException(
        'Delete the assignments of this practice before deleting it',
      );
    const ofActivity = { activityVersion: { activityId: id } };
    const questions = await tx.question.findMany({
      where: {
        questionVersions: { some: { assessmentItems: { some: ofActivity } } },
      },
      select: { id: true },
    });
    await tx.answerKeyOption.deleteMany({
      where: { entry: { answerKeyVersion: ofActivity } },
    });
    await tx.answerKeyEntry.deleteMany({
      where: { answerKeyVersion: ofActivity },
    });
    await tx.answerKeyVersion.deleteMany({ where: ofActivity });
    await tx.itemSkill.deleteMany({ where: { assessmentItem: ofActivity } });
    await tx.assessmentItem.deleteMany({ where: ofActivity });
    // Questions still used by another practice stay in the bank.
    const unused = await tx.question.findMany({
      where: {
        id: { in: questions.map((question) => question.id) },
        questionVersions: { every: { assessmentItems: { none: {} } } },
      },
      select: { id: true },
    });
    const questionId = { in: unused.map((question) => question.id) };
    await tx.questionOption.deleteMany({
      where: { questionVersion: { questionId } },
    });
    await tx.questionVersion.deleteMany({ where: { questionId } });
    await tx.question.deleteMany({ where: { id: questionId } });
    await tx.activityVersion.deleteMany({ where: { activityId: id } });
    await tx.practiceActivity.delete({ where: { id } });
  }
  await tx.learningItemSkill.deleteMany({ where: { learningItemId: id } });
  await tx.learningItem.delete({ where: { id } });
}
