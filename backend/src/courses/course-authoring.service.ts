import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma.service.js';
import { AccessService } from '../auth/access.service.js';
import type { Actor } from '../auth/auth.service.js';
import { date, integer, object, text, uuid } from '../auth/validation.js';
import { serializable } from '../submissions/transaction.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { lessonLinks } from './lesson-links.js';
import { lessonFileIds } from '../files/file-types.js';
import { FilesService } from '../files/files.service.js';
import { afterItem, renumberItems } from './item-order.js';
import {
  creationStatus,
  deleteDraftItem,
  itemFileIds,
  publishPractice,
} from './item-drafts.js';
@Injectable()
export class CourseAuthoringService {
  private readonly notifier: NotifierService;
  private readonly files: FilesService;
  // Inject required services.
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    notifier?: NotifierService,
    files?: FilesService,
  ) {
    this.notifier = notifier ?? new NotifierService(prisma);
    this.files = files ?? new FilesService(prisma);
  }
  // Resolves where a new item goes. Clients either choose a place in the
  // section (afterItemId, default last) or send an explicit position.
  private async placement(courseId: string, dto: Record<string, unknown>) {
    const sectionId =
      dto.sectionId == null ? null : uuid(dto.sectionId, 'sectionId');
    if (
      sectionId &&
      !(await this.prisma.chapter.findFirst({
        where: { id: sectionId, courseId },
      }))
    )
      throw new BadRequestException('Section must belong to this course');
    const after = afterItem(dto.afterItemId);
    const position =
      dto.position === undefined || after !== undefined
        ? undefined
        : integer(dto.position, 'position', 1);
    return { sectionId, after, position };
  }

  // Create a lesson: required text plus optional links and uploaded PDFs.
  async lesson(courseId: string, input: unknown, actor: Actor) {
    await this.access.instructor(actor, courseId);
    const dto = object(input),
      title = text(dto.title, 'title', 240),
      content = text(dto.contentText, 'contentText', 100000),
      links = dto.links === undefined ? [] : lessonLinks(dto.links),
      fileIds = dto.fileIds === undefined ? [] : lessonFileIds(dto.fileIds);
    await this.files.attachable(fileIds, 'PDF', actor);
    const summary = dto.summary == null ? null : text(dto.summary, 'summary');
    const status = creationStatus(dto.status);
    const { sectionId, after, position } = await this.placement(courseId, dto);
    const item = await serializable(this.prisma, async (tx) => {
      const created = await tx.learningItem.create({
        data: {
          courseId,
          chapterId: sectionId,
          kind: 'LESSON',
          title,
          position: position ?? 1,
          status,
          lesson: {
            create: {
              summary,
              lessonMaterials: {
                create: [
                  { kind: 'TEXT', position: 1, contentText: content },
                  ...links.map((externalUrl, index) => ({
                    kind: 'URL' as const,
                    position: index + 2,
                    externalUrl,
                  })),
                  ...fileIds.map((fileAssetId, index) => ({
                    kind: 'FILE' as const,
                    position: links.length + index + 2,
                    fileAssetId,
                  })),
                ],
              },
            },
          },
        },
      });
      if (position !== undefined) return created;
      const order = await renumberItems(tx, courseId, {
        itemId: created.id,
        after,
      });
      return { ...created, position: order.get(created.id)! };
    });
    if (status === 'PUBLISHED')
      await this.notifier.announce({
        courseId,
        key: item.id,
        title: `New lesson: ${title}`,
        body: `A new lesson "${title}" is available in your course.`,
        navigationPath: `/courses/${courseId}/lessons/${item.id}`,
      });
    const { chapterId, ...lesson } = item;
    return { ...lesson, sectionId: chapterId };
  }

  private async audit(
    db: PrismaService | Prisma.TransactionClient,
    actor: Actor,
    action: string,
    entityType: string,
    entityKey: string,
    beforeJson: Prisma.InputJsonObject,
    afterJson: Prisma.InputJsonObject,
  ) {
    await db.auditEvent.create({
      data: {
        actorId: actor.id,
        action,
        entityType,
        entityKey,
        beforeJson,
        afterJson,
      },
    });
  }

  private status(value: unknown) {
    if (value !== 'PUBLISHED' && value !== 'HIDDEN')
      throw new BadRequestException('status must be PUBLISHED or HIDDEN');
    return value;
  }

  // PATCH /courses/:id/sections/:sectionId { title?, position?, status? }
  // Hiding a chapter hides every item in it from learners; nothing is deleted.
  async updateSection(
    courseId: string,
    sectionId: string,
    input: unknown,
    actor: Actor,
  ) {
    await this.access.instructor(actor, courseId);
    const dto = object(input);
    const data: Prisma.ChapterUpdateInput = {};
    if (dto.title !== undefined) data.title = text(dto.title, 'title', 240);
    if (dto.position !== undefined)
      data.position = integer(dto.position, 'position', 1);
    if (dto.status !== undefined) data.status = this.status(dto.status);
    if (!Object.keys(data).length)
      throw new BadRequestException('Nothing to update');
    const before = await this.prisma.chapter.findFirst({
      where: { id: sectionId, courseId },
    });
    if (!before) throw new NotFoundException('Section not found');
    let updated;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        const section = await tx.chapter.update({
          where: { id: sectionId },
          data,
        });
        // Items are numbered across the course, so they follow their section.
        if (data.position !== undefined) await renumberItems(tx, courseId);
        return section;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Another section already uses this position',
        );
      throw error;
    }
    await this.audit(
      this.prisma,
      actor,
      'COURSE_SECTION_UPDATED',
      'Chapter',
      sectionId,
      { title: before.title, position: before.position, status: before.status },
      {
        title: updated.title,
        position: updated.position,
        status: updated.status,
      },
    );
    if (before.status !== 'PUBLISHED' && updated.status === 'PUBLISHED') {
      const items = await this.prisma.learningItem.findMany({
        where: { chapterId: sectionId, status: 'PUBLISHED' },
        select: { id: true, title: true, kind: true },
      });
      for (const item of items) await this.announceItem(courseId, item);
    }
    return updated;
  }

  private announceItem(
    courseId: string,
    item: { id: string; title: string; kind: string },
  ) {
    const lesson = item.kind === 'LESSON';
    return this.notifier.announce({
      courseId,
      key: item.id,
      title: `${lesson ? 'New lesson' : 'New practice'}: ${item.title}`,
      body: `"${item.title}" is now available in your course.`,
      navigationPath: `/courses/${courseId}/${lesson ? 'lessons' : 'practices'}/${item.id}`,
    });
  }

  // PATCH /courses/:id/items/:itemId
  // { title?, position?, status?, sectionId?, summary?, contentText?, links?, fileIds? }
  // Publishing a draft also publishes its practice version and answer key; a
  // published item never returns to draft. Moving to another section puts the
  // item last there. summary/contentText/links/fileIds apply to lessons; links
  // and fileIds replace the lesson's links and PDFs in order ([] removes them);
  // links are shown before files. Practice prompts are versioned and
  // are not edited in place, so past attempts keep the prompt they answered.
  async updateItem(
    courseId: string,
    itemId: string,
    input: unknown,
    actor: Actor,
  ) {
    await this.access.instructor(actor, courseId);
    const dto = object(input);
    const before = await this.prisma.learningItem.findFirst({
      where: { id: itemId, courseId },
      include: {
        lesson: {
          include: { lessonMaterials: { orderBy: { position: 'asc' } } },
        },
      },
    });
    if (!before) throw new NotFoundException('Learning item not found');
    const data: Prisma.LearningItemUncheckedUpdateInput = {};
    if (dto.title !== undefined) data.title = text(dto.title, 'title', 240);
    if (dto.position !== undefined)
      data.position = integer(dto.position, 'position', 1);
    if (dto.status !== undefined) data.status = this.status(dto.status);
    if (before.status === 'DRAFT' && data.status === 'HIDDEN')
      throw new BadRequestException(
        'Drafts are already hidden from learners; publish or delete them',
      );
    if (dto.sectionId !== undefined) {
      const sectionId =
        dto.sectionId === null ? null : uuid(dto.sectionId, 'sectionId');
      if (
        sectionId &&
        !(await this.prisma.chapter.findFirst({
          where: { id: sectionId, courseId },
        }))
      )
        throw new BadRequestException('Section must belong to this course');
      data.chapterId = sectionId;
    }
    const lessonEdit =
      dto.summary !== undefined ||
      dto.contentText !== undefined ||
      dto.links !== undefined ||
      dto.fileIds !== undefined;
    if (lessonEdit && !before.lesson)
      throw new BadRequestException(
        'summary, contentText, links and fileIds can only be edited on lessons',
      );
    const links = dto.links === undefined ? undefined : lessonLinks(dto.links);
    const attached = (before.lesson?.lessonMaterials ?? []).flatMap(
      (material) => material.fileAssetId ?? [],
    );
    const fileIds =
      dto.fileIds === undefined ? undefined : lessonFileIds(dto.fileIds);
    if (fileIds) await this.files.attachable(fileIds, 'PDF', actor, attached);
    const summary =
      dto.summary === undefined
        ? undefined
        : dto.summary === null || dto.summary === ''
          ? null
          : text(dto.summary, 'summary');
    const contentText =
      dto.contentText === undefined
        ? undefined
        : text(dto.contentText, 'contentText', 100000);
    if (!Object.keys(data).length && !lessonEdit)
      throw new BadRequestException('Nothing to update');
    const textMaterial = before.lesson?.lessonMaterials.find(
      (material) => material.kind === 'TEXT',
    );
    const moved =
      data.chapterId !== undefined &&
      data.chapterId !== before.chapterId &&
      data.position === undefined;
    const updated = await serializable(this.prisma, async (tx) => {
      let item = await tx.learningItem.update({
        where: { id: itemId },
        data,
      });
      if (moved) {
        const order = await renumberItems(tx, courseId, {
          itemId,
          after: undefined,
        });
        item = { ...item, position: order.get(itemId)! };
      }
      if (
        before.status === 'DRAFT' &&
        item.status === 'PUBLISHED' &&
        item.kind === 'PRACTICE'
      )
        await publishPractice(tx, itemId);
      if (summary !== undefined)
        await tx.lesson.update({ where: { id: itemId }, data: { summary } });
      if (contentText !== undefined) {
        if (textMaterial)
          await tx.lessonMaterial.update({
            where: { id: textMaterial.id },
            data: { contentText },
          });
        else
          await tx.lessonMaterial.create({
            data: {
              lessonId: itemId,
              kind: 'TEXT',
              position:
                Math.max(
                  0,
                  ...(before.lesson?.lessonMaterials.map((m) => m.position) ??
                    []),
                ) + 1,
              contentText,
            },
          });
      }
      if (links !== undefined || fileIds !== undefined) {
        // Rebuild links and files after the text; what was not sent is kept.
        const current = await tx.lessonMaterial.findMany({
          where: { lessonId: itemId, kind: { in: ['URL', 'FILE'] } },
          orderBy: { position: 'asc' },
        });
        const materials = [
          ...(links ?? current.flatMap((m) => m.externalUrl ?? [])).map(
            (externalUrl) => ({ kind: 'URL' as const, externalUrl }),
          ),
          ...(fileIds ?? current.flatMap((m) => m.fileAssetId ?? [])).map(
            (fileAssetId) => ({ kind: 'FILE' as const, fileAssetId }),
          ),
        ];
        await tx.lessonMaterial.deleteMany({
          where: { lessonId: itemId, kind: { in: ['URL', 'FILE'] } },
        });
        const kept = await tx.lessonMaterial.findMany({
          where: { lessonId: itemId },
          select: { position: true },
        });
        const last = Math.max(0, ...kept.map((m) => m.position));
        if (materials.length)
          await tx.lessonMaterial.createMany({
            data: materials.map((material, index) => ({
              lessonId: itemId,
              position: last + index + 1,
              ...material,
            })),
          });
      }
      await this.audit(
        tx,
        actor,
        'LEARNING_ITEM_UPDATED',
        'LearningItem',
        itemId,
        {
          title: before.title,
          position: before.position,
          status: before.status,
          sectionId: before.chapterId,
        },
        {
          title: item.title,
          position: item.position,
          status: item.status,
          sectionId: item.chapterId,
          ...(summary !== undefined ? { summaryChanged: true } : {}),
          ...(contentText !== undefined ? { contentChanged: true } : {}),
          ...(links !== undefined ? { linkCount: links.length } : {}),
          ...(fileIds !== undefined ? { fileCount: fileIds.length } : {}),
        },
      );
      return item;
    });
    if (fileIds)
      await this.files.removeUnused(
        attached.filter((id) => !fileIds.includes(id)),
      );
    if (before.status !== 'PUBLISHED' && updated.status === 'PUBLISHED')
      await this.announceItem(courseId, updated);
    const { chapterId, ...item } = updated;
    return { ...item, sectionId: chapterId };
  }

  // DELETE /courses/:id/items/:itemId (drafts only)
  async deleteItem(courseId: string, itemId: string, actor: Actor) {
    await this.access.instructor(actor, courseId);
    let fileIds: string[] = [];
    await this.deleting(() =>
      serializable(this.prisma, async (tx) => {
        const item = await tx.learningItem.findFirst({
          where: { id: itemId, courseId },
          select: { id: true, kind: true, title: true, status: true },
        });
        if (!item) throw new NotFoundException('Learning item not found');
        if (item.status !== 'DRAFT')
          throw new ConflictException(
            'Only drafts can be deleted; hide published content instead',
          );
        fileIds = await itemFileIds(tx, itemId);
        await deleteDraftItem(tx, item);
        await renumberItems(tx, courseId);
        await this.audit(
          tx,
          actor,
          'DRAFT_ITEM_DELETED',
          'LearningItem',
          itemId,
          { courseId, title: item.title, kind: item.kind },
          {},
        );
      }),
    );
    await this.files.removeUnused(fileIds);
    return { id: itemId, deleted: true };
  }

  private async deleting(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      )
        throw new ConflictException('This draft is in use; it was not deleted');
      throw error;
    }
  }

  // PUT /courses/:id/items/order { sectionId, itemIds }
  // itemIds lists every item of the section (null = no section) in order.
  async orderItems(courseId: string, input: unknown, actor: Actor) {
    await this.access.instructor(actor, courseId);
    const dto = object(input);
    const sectionId =
      dto.sectionId == null ? null : uuid(dto.sectionId, 'sectionId');
    if (!Array.isArray(dto.itemIds) || !dto.itemIds.length)
      throw new BadRequestException('itemIds must list the section items');
    const itemIds = dto.itemIds.map((id) => uuid(id, 'itemIds'));
    return serializable(this.prisma, async (tx) => {
      const current = await tx.learningItem.findMany({
        where: { courseId, chapterId: sectionId },
        select: { id: true },
      });
      const known = new Set(current.map((item) => item.id));
      if (
        new Set(itemIds).size !== itemIds.length ||
        itemIds.length !== known.size ||
        itemIds.some((id) => !known.has(id))
      )
        throw new ConflictException(
          'The section has changed. Refresh and try again.',
        );
      for (const [index, id] of itemIds.entries())
        await tx.learningItem.update({
          where: { id },
          data: { position: index + 1 },
        });
      await renumberItems(tx, courseId);
      await this.audit(
        tx,
        actor,
        'LEARNING_ITEMS_REORDERED',
        'Course',
        courseId,
        {},
        { sectionId, itemIds },
      );
      return { sectionId, itemIds };
    });
  }

  // Create a course section (stored as Chapter in Prisma).
  async section(courseId: string, input: unknown, actor: Actor) {
    await this.access.instructor(actor, courseId);
    const dto = object(input);
    return this.prisma.chapter.create({
      data: {
        courseId,
        title: text(dto.title, 'title', 240),
        position: integer(dto.position, 'position', 1),
      },
    });
  }
  // Create a Writing or Speaking activity.
  async activity(courseId: string, input: unknown, actor: Actor) {
    await this.access.instructor(actor, courseId);
    const dto = object(input);
    if (!['WRITING', 'SPEAKING'].includes(String(dto.skillArea)))
      throw new BadRequestException(
        'This endpoint creates Writing/Speaking activities; objective activities use the question bank',
      );
    const skillArea = dto.skillArea as 'WRITING' | 'SPEAKING';
    const promptText = text(dto.promptText, 'promptText'),
      instructions = text(dto.instructions, 'instructions');
    const title = text(dto.title, 'title', 240);
    const status = creationStatus(dto.status);
    const difficulty = integer(dto.difficulty, 'difficulty', 1, 5),
      expectedMinutes = integer(dto.expectedMinutes, 'expectedMinutes', 1, 240);
    if (
      !Array.isArray(dto.skillIds) ||
      !dto.skillIds.length ||
      dto.skillIds.length > 20
    )
      throw new BadRequestException('Provide 1-20 skillIds');
    const skillIds = [...new Set(dto.skillIds.map((s) => uuid(s, 'skillId')))];
    if (
      (await this.prisma.skill.count({
        where: { id: { in: skillIds }, status: 'PUBLISHED', skillArea },
      })) !== skillIds.length
    )
      throw new BadRequestException(
        'Skills must be published and match the activity',
      );
    const { sectionId, after, position } = await this.placement(courseId, dto);
    const created = await serializable(this.prisma, async (tx) => {
      const item = await tx.learningItem.create({
        data: {
          courseId,
          chapterId: sectionId,
          kind: 'PRACTICE',
          title,
          position: position ?? 1,
          status,
          learningItemSkills: {
            create: skillIds.map((skillId) => ({
              skillId,
              purpose: 'PRACTISE',
            })),
          },
          practiceActivity: {
            create: {
              creatorId: actor.id,
              skillArea,
              responseMode: skillArea,
              activityVersions: {
                create: {
                  promptText,
                  instructions,
                  difficulty,
                  expectedMinutes,
                  publishedAt: status === 'PUBLISHED' ? new Date() : null,
                  contentHash: createHash('sha256')
                    .update(JSON.stringify({ promptText, instructions }))
                    .digest('hex'),
                },
              },
            },
          },
        },
        include: { practiceActivity: { include: { activityVersions: true } } },
      });
      if (position !== undefined) return item;
      const order = await renumberItems(tx, courseId, {
        itemId: item.id,
        after,
      });
      return { ...item, position: order.get(item.id)! };
    });
    if (status === 'PUBLISHED')
      await this.notifier.announce({
        courseId,
        key: created.id,
        title: `New practice: ${title}`,
        body: `A new ${skillArea.toLowerCase()} practice "${title}" is available in your course.`,
        navigationPath: `/courses/${courseId}/practices/${created.id}`,
      });
    return created;
  }

  // Checks that a version can be assigned in this course and returns its
  // activity. Drafts may refer to a draft practice; publishing needs the
  // practice (and the answer key of a quiz) to be published.
  private async assignable(
    tx: Prisma.TransactionClient,
    courseId: string,
    activityVersionId: string,
    rubricVersionId: string | null,
    publishing: boolean,
  ) {
    const version = await tx.activityVersion.findUnique({
      where: { id: activityVersionId },
      include: { activity: { include: { learningItem: true } } },
    });
    if (!version || version.activity.learningItem.courseId !== courseId)
      throw new NotFoundException('Activity version not found in this course');
    if (
      publishing &&
      (!version.publishedAt ||
        version.publishedAt > new Date() ||
        version.activity.learningItem.status !== 'PUBLISHED')
    )
      throw new ConflictException(
        'Publish the practice before publishing its assignment',
      );
    if (version.activity.responseMode !== 'OBJECTIVE') {
      const rubric = rubricVersionId
        ? await tx.rubricVersion.findUnique({
            where: { id: rubricVersionId },
            include: { rubricCriterions: true },
          })
        : null;
      if (
        !rubric?.publishedAt ||
        rubric.publishedAt > new Date() ||
        !rubric.rubricCriterions.length ||
        !rubric.taskType.startsWith(version.activity.responseMode)
      )
        throw new BadRequestException(
          'A matching published rubric is required',
        );
    } else if (
      publishing &&
      !(await tx.answerKeyVersion.findFirst({
        where: { activityVersionId, publishedAt: { lte: new Date() } },
      }))
    )
      throw new BadRequestException('Publish an answer key first');
    return version;
  }

  // Announced once per assignment; later versions do not notify again.
  private announceAssignment(
    courseId: string,
    title: string,
    version: { assignmentId: string; activityId: string; dueAt: Date | null },
  ) {
    return this.notifier.announce({
      courseId,
      key: `ASSIGNMENT:${version.assignmentId}`,
      title: `New assignment: ${title}`,
      body: version.dueAt
        ? `"${title}" is now open. Due ${version.dueAt.toISOString()}.`
        : `"${title}" is now open.`,
      navigationPath: `/courses/${courseId}/practices/${version.activityId}`,
    });
  }

  // Create an assignment or a new version, as a draft or published.
  async assignment(
    courseId: string,
    input: unknown,
    actor: Actor,
    existingId?: string,
  ) {
    await this.access.instructor(actor, courseId);
    const dto = object(input),
      activityVersionId = uuid(dto.activityVersionId, 'activityVersionId');
    const title = text(dto.title, 'title', 240);
    if (!['PRACTICE', 'GRADED'].includes(String(dto.mode)))
      throw new BadRequestException('Invalid assignment mode');
    const mode = dto.mode as 'PRACTICE' | 'GRADED';
    const maxAttempts = integer(dto.maxAttempts ?? 1, 'maxAttempts', 1, 100),
      maxRevisions = integer(dto.maxRevisions ?? 1, 'maxRevisions', 1, 100);
    const opensAt = dto.opensAt == null ? null : date(dto.opensAt, 'opensAt'),
      dueAt = dto.dueAt == null ? null : date(dto.dueAt, 'dueAt');
    if (opensAt && dueAt && opensAt >= dueAt)
      throw new BadRequestException('dueAt must be after opensAt');
    const timeLimitSeconds =
      dto.timeLimitSeconds == null
        ? null
        : integer(dto.timeLimitSeconds, 'timeLimitSeconds', 1, 86400);
    if (dto.allowLate !== undefined && typeof dto.allowLate !== 'boolean')
      throw new BadRequestException('allowLate must be boolean');
    const releasePolicy = object(dto.releasePolicyJson);
    if (
      !['IMMEDIATE', 'AFTER_DUE_DATE', 'SCHEDULED', 'MANUAL'].includes(
        String(releasePolicy.releaseMode),
      )
    )
      throw new BadRequestException('Invalid releaseMode');
    if (releasePolicy.releaseMode === 'AFTER_DUE_DATE' && !dueAt)
      throw new BadRequestException('dueAt required');
    if (releasePolicy.releaseMode === 'SCHEDULED')
      date(releasePolicy.releaseAt, 'releaseAt');
    const status = creationStatus(dto.status);
    const rubricVersionId =
      dto.rubricVersionId == null
        ? null
        : uuid(dto.rubricVersionId, 'rubricVersionId');
    const version = await serializable(this.prisma, async (tx) => {
      const activity = await this.assignable(
        tx,
        courseId,
        activityVersionId,
        rubricVersionId,
        status === 'PUBLISHED',
      );
      let assignment;
      if (existingId) {
        assignment = await tx.assignment.findUnique({
          where: { id: existingId },
        });
        if (
          !assignment ||
          assignment.courseId !== courseId ||
          assignment.activityId !== activity.activityId
        )
          throw new ConflictException(
            'Assignment versions must retain the same course and activity',
          );
      } else
        assignment = await tx.assignment.create({
          data: {
            courseId,
            activityId: activity.activityId,
            creatorId: actor.id,
            title,
          },
        });
      const previous = await tx.assignmentVersion.findFirst({
        where: { assignmentId: assignment.id },
        orderBy: { versionNo: 'desc' },
      });
      if (previous && !previous.publishedAt)
        throw new ConflictException(
          'This assignment already has a draft version; publish or delete it first',
        );
      return tx.assignmentVersion.create({
        data: {
          assignmentId: assignment.id,
          activityId: activity.activityId,
          activityVersionId,
          rubricVersionId,
          versionNo: (previous?.versionNo ?? 0) + 1,
          mode,
          opensAt,
          dueAt,
          timeLimitSeconds,
          maxAttempts,
          maxRevisions,
          allowLate: dto.allowLate === true,
          releasePolicyJson: releasePolicy as Prisma.InputJsonObject,
          publishedAt: status === 'PUBLISHED' ? new Date() : null,
        },
      });
    });
    if (status === 'PUBLISHED')
      await this.announceAssignment(courseId, title, version);
    return version;
  }

  private async draftVersion(
    tx: Prisma.TransactionClient,
    courseId: string,
    assignmentId: string,
    versionId: string,
  ) {
    const version = await tx.assignmentVersion.findFirst({
      where: { id: versionId, assignmentId, assignment: { courseId } },
      include: { assignment: { select: { title: true } } },
    });
    if (!version) throw new NotFoundException('Assignment version not found');
    if (version.publishedAt)
      throw new ConflictException(
        'This assignment version is already published',
      );
    return version;
  }

  // POST /courses/:id/assignments/:assignmentId/versions/:versionId/publish
  async publishVersion(
    courseId: string,
    assignmentId: string,
    versionId: string,
    actor: Actor,
  ) {
    await this.access.instructor(actor, courseId);
    const { title, version } = await serializable(this.prisma, async (tx) => {
      const draft = await this.draftVersion(
        tx,
        courseId,
        assignmentId,
        versionId,
      );
      await this.assignable(
        tx,
        courseId,
        draft.activityVersionId,
        draft.rubricVersionId,
        true,
      );
      const version = await tx.assignmentVersion.update({
        where: { id: versionId },
        data: { publishedAt: new Date() },
      });
      return { title: draft.assignment.title, version };
    });
    await this.announceAssignment(courseId, title, version);
    return version;
  }

  // DELETE /courses/:id/assignments/:assignmentId/versions/:versionId
  // Drafts only. An assignment left without versions is deleted too.
  async deleteVersion(
    courseId: string,
    assignmentId: string,
    versionId: string,
    actor: Actor,
  ) {
    await this.access.instructor(actor, courseId);
    await this.deleting(() =>
      serializable(this.prisma, async (tx) => {
        const draft = await this.draftVersion(
          tx,
          courseId,
          assignmentId,
          versionId,
        );
        await tx.assignmentVersion.delete({ where: { id: versionId } });
        if (!(await tx.assignmentVersion.count({ where: { assignmentId } })))
          await tx.assignment.delete({ where: { id: assignmentId } });
        await this.audit(
          tx,
          actor,
          'DRAFT_ASSIGNMENT_VERSION_DELETED',
          'Assignment',
          assignmentId,
          { title: draft.assignment.title, versionNo: draft.versionNo },
          {},
        );
      }),
    );
    return { id: versionId, deleted: true };
  }
}
