import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PrismaService } from '../prisma.service.js';
import type { Actor } from '../auth/auth.service.js';
import { visibleItemWhere } from '../courses/visibility.js';
import { detectMimeType, fileName, PDF } from './file-types.js';

export type Upload = { buffer: Buffer; originalname: string; size: number };

// Uploaded PDFs and audio. Contents live on disk under FILE_STORAGE_DIR; the
// database keeps the owner, name, type and storage key.
@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly directory = resolve(
    process.env.FILE_STORAGE_DIR || 'storage/files',
  );
  constructor(private readonly prisma: PrismaService) {}

  async upload(file: Upload | undefined, actor: Actor) {
    if (!file?.size) throw new BadRequestException('Choose a file to upload');
    const mimeType = detectMimeType(file.buffer);
    if (!mimeType)
      throw new BadRequestException(
        'Only PDF files and MP3, M4A, WAV or OGG audio can be uploaded',
      );
    const storageKey = randomUUID();
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, storageKey), file.buffer, {
      flag: 'wx',
    });
    try {
      const asset = await this.prisma.fileAsset.create({
        data: {
          ownerId: actor.id,
          storageKey,
          originalName: fileName(file.originalname),
          mimeType,
          byteSize: file.size,
          contentHash: createHash('sha256').update(file.buffer).digest('hex'),
        },
      });
      return {
        id: asset.id,
        originalName: asset.originalName,
        mimeType,
        byteSize: file.size,
      };
    } catch (error) {
      await this.remove(storageKey);
      throw error;
    }
  }

  // Readable by its owner, administrators, instructors of a course using it,
  // enrolled learners once its lesson is visible, and learners with an attempt
  // at its quiz. Everyone else gets the same answer as for a missing file.
  async read(id: string, actor: Actor) {
    const instructed = {
      courseInstructors: { some: { instructorId: actor.id } },
    } satisfies Prisma.CourseWhereInput;
    const asset = await this.prisma.fileAsset.findFirst({
      where: {
        id,
        ...(actor.roles.includes('ADMIN')
          ? {}
          : {
              OR: [
                { ownerId: actor.id },
                {
                  lessonMaterials: {
                    some: { lesson: { learningItem: { course: instructed } } },
                  },
                },
                {
                  lessonMaterials: {
                    some: {
                      lesson: {
                        learningItem: {
                          ...visibleItemWhere,
                          course: {
                            enrollments: {
                              some: {
                                learnerId: actor.id,
                                status: { in: ['ACTIVE', 'COMPLETED'] },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
                {
                  questionVersions: {
                    some: {
                      assessmentItems: {
                        some: {
                          activityVersion: {
                            OR: [
                              {
                                activity: {
                                  learningItem: { course: instructed },
                                },
                              },
                              {
                                assignmentVersions: {
                                  some: {
                                    attempts: { some: { learnerId: actor.id } },
                                  },
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  },
                },
              ],
            }),
      },
    });
    if (!asset) throw new NotFoundException('File not found');
    try {
      const data = await readFile(join(this.directory, asset.storageKey));
      return { data, name: asset.originalName, mimeType: asset.mimeType };
    } catch (error) {
      this.logger.error(`File ${asset.id} cannot be read from storage`, error);
      throw new NotFoundException('File not found');
    }
  }

  // Checks that the files exist, have the expected type and may be attached by
  // this author: their own uploads, or files the content already uses.
  async attachable(
    ids: string[],
    kind: 'PDF' | 'AUDIO',
    actor: Actor,
    attached: string[] = [],
  ) {
    if (!ids.length) return;
    const found = await this.prisma.fileAsset.count({
      where: {
        id: { in: ids },
        mimeType: kind === 'PDF' ? PDF : { startsWith: 'audio/' },
        OR: [{ ownerId: actor.id }, { id: { in: attached } }],
      },
    });
    if (found !== ids.length)
      throw new BadRequestException(
        kind === 'PDF'
          ? 'Attach PDF files that you uploaded'
          : 'Attach an audio file that you uploaded',
      );
  }

  // Deletes files that nothing refers to any more. Content has already been
  // saved at this point, so a failure is logged instead of reported.
  async removeUnused(ids: string[]) {
    for (const id of ids)
      try {
        const asset = await this.prisma.fileAsset.findFirst({
          where: {
            id,
            lessonMaterials: { none: {} },
            questionVersions: { none: {} },
            submissionRevisions: { none: {} },
            knowledgeDocumentVersions: { none: {} },
          },
          select: { storageKey: true },
        });
        if (!asset) continue;
        await this.prisma.fileAsset.delete({ where: { id } });
        await this.remove(asset.storageKey);
      } catch (error) {
        this.logger.error(`Unused file ${id} was not deleted`, error);
      }
  }

  private remove(storageKey: string) {
    return rm(join(this.directory, storageKey), { force: true });
  }
}
