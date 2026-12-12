import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../prisma.service.js';
import { AuthService, type Actor } from '../auth/auth.service.js';
import { AccessService } from '../auth/access.service.js';
import { CoursesService } from '../courses/courses.service.js';
import { CourseAuthoringService } from '../courses/course-authoring.service.js';
import { FilesService } from '../files/files.service.js';
import { QuizAuthoringService } from '../courses/quiz-authoring.service.js';
import { SubmissionsService } from '../submissions/submissions.service.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { RecommendationsService } from '../recommendations/recommendations.service.js';
import { GradingService } from './grading.service.js';
import { GradingConfigService } from './grading-config.service.js';
import { PublicationService } from './publication.service.js';
import { GradingWorker } from './grading.worker.js';
import { GradingProvider, ProviderFailure } from './grading-provider.js';
import { hashPassword } from '../common/crypto.js';

const testUrl = process.env.CORE_TEST_DATABASE_URL;
// Opt-in integration tests never connect to the ordinary DATABASE_URL.
describe.skipIf(!testUrl)('core modules against isolated PostgreSQL', () => {
  let db: PrismaService,
    auth: AuthService,
    access: AccessService,
    courses: CoursesService,
    author: CourseAuthoringService,
    submissions: SubmissionsService,
    grading: GradingService,
    reviews: ReviewsService,
    recommendations: RecommendationsService,
    publication: PublicationService;
  let learner: Actor,
    other: Actor,
    teacher: Actor,
    teacher2: Actor,
    admin: Actor;
  let courseId: string,
    assignmentId: string,
    rubricId: string,
    skillId: string,
    revisionId: string,
    reviewId: string,
    attemptId: string,
    acceptedId: string;
  const suffix = randomUUID();
  const provider = { evaluate: vi.fn() };
  const storage = mkdtempSync(join(tmpdir(), 'ielts-files-'));
  let worker: GradingWorker;
  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      !url.pathname.endsWith('_test')
    )
      throw new Error(
        'CORE_TEST_DATABASE_URL must be a local disposable *_test database',
      );
    vi.stubEnv('DATABASE_URL', testUrl!);
    vi.stubEnv('FILE_STORAGE_DIR', storage);
    vi.stubEnv(
      'AUTH_TOKEN_SECRET',
      'integration-test-secret-at-least-32-bytes',
    );
    db = new PrismaService();
    await db.$connect();
    auth = new AuthService(db);
    access = new AccessService(db);
    publication = new PublicationService(db);
    grading = new GradingService(db, access, publication);
    submissions = new SubmissionsService(db, access, grading);
    courses = new CoursesService(db, access);
    author = new CourseAuthoringService(db, access);
    reviews = new ReviewsService(db, access, grading, publication);
    recommendations = new RecommendationsService(db, access);
    worker = new GradingWorker(
      db,
      grading,
      provider as unknown as GradingProvider,
      publication,
    );
    const makeUser = async (name: string, roleCode: string) => {
      const role = await db.role.upsert({
        where: { code: roleCode },
        update: {},
        create: { code: roleCode, name: roleCode },
      });
      const user = await db.user.create({
        data: {
          email: name + suffix + '@test.example',
          displayName: name,
          passwordHash: hashPassword('TestPassword123'),
          userRoles: { create: { roleId: role.id } },
        },
      });
      return auth.getProfile(user.id);
    };
    learner = await makeUser('learner', 'LEARNER');
    other = await makeUser('other', 'LEARNER');
    teacher = await makeUser('teacher', 'INSTRUCTOR');
    teacher2 = await makeUser('teacher2', 'INSTRUCTOR');
    admin = await makeUser('admin', 'ADMIN');
    const course = await courses.create(
      {
        title: 'Core test',
        description: 'Integration fixture',
        completionPolicyJson: { mode: 'ALL_REQUIRED_ITEMS' },
      },
      teacher,
    );
    courseId = course.id;
    await db.courseInstructor.create({
      data: { courseId, instructorId: teacher2.id, responsibility: 'REVIEWER' },
    });
    const skill = await db.skill.create({
      data: {
        code: 'TEST_' + suffix,
        name: 'Idea development',
        skillArea: 'WRITING',
        observableDefinition: 'Test skill definition',
        status: 'PUBLISHED',
      },
    });
    skillId = skill.id;
    const config = new GradingConfigService(db, access);
    const rubric = await config.rubric(
      {
        rubricCode: 'TEST_' + suffix,
        versionNo: 1,
        title: 'Test rubric',
        taskType: 'WRITING_TASK_2',
        criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
          code,
          name: code,
          definition: 'Test definition',
        })),
      },
      teacher,
    );
    rubricId = rubric.id;
    await config.config(
      {
        rubricVersionId: rubric.id,
        modelId: 'test-model',
        promptCode: 'TEST_' + suffix,
        promptVersionNo: 1,
        instructions: 'Test only',
        outputSchemaJson: {},
      },
      admin,
    );
    const activity = await author.activity(
      courseId,
      {
        title: 'Writing fixture',
        skillArea: 'WRITING',
        position: 1,
        promptText: 'Discuss urban transport.',
        instructions: 'Write an essay.',
        difficulty: 2,
        expectedMinutes: 30,
        skillIds: [skillId],
      },
      teacher,
    );
    const activityVersionId = activity.practiceActivity!.activityVersions[0].id;
    const assignment = await author.assignment(
      courseId,
      {
        title: 'Writing test',
        activityVersionId,
        rubricVersionId: rubric.id,
        mode: 'GRADED',
        maxAttempts: 2,
        maxRevisions: 3,
        releasePolicyJson: { releaseMode: 'IMMEDIATE' },
      },
      teacher,
    );
    assignmentId = assignment.assignmentId;
    await author.assignment(
      courseId,
      {
        title: 'Targeted writing practice',
        activityVersionId,
        rubricVersionId: rubric.id,
        mode: 'PRACTICE',
        maxAttempts: 5,
        maxRevisions: 2,
        releasePolicyJson: { releaseMode: 'IMMEDIATE' },
      },
      teacher,
    );
    await courses.update(
      courseId,
      { status: 'PUBLISHED', enrollmentOpen: true },
      teacher,
    );
    await courses.enrollCourse(courseId, learner);
    await courses.enrollCourse(courseId, other);
  }, 30000);
  afterAll(async () => {
    rmSync(storage, { recursive: true, force: true });
    // Leave fixtures inspectable, but do not leave work from this suite queued
    // for the next run's worker. Only this suite's learners are affected.
    if (db && learner && other) {
      const runs = await db.gradingRun.findMany({
        where: {
          revision: { attempt: { learnerId: { in: [learner.id, other.id] } } },
          status: { in: ['QUEUED', 'RUNNING'] },
        },
        select: { id: true },
      });
      await db.gradingRun.updateMany({
        where: { id: { in: runs.map((r) => r.id) } },
        data: {
          status: 'FAILED',
          errorCode: 'TEST_FINISHED',
          processingToken: null,
          leaseUntil: null,
        },
      });
      await db.outboxEvent.updateMany({
        where: {
          aggregateId: { in: runs.map((r) => r.id) },
          eventType: 'GradeRequested',
        },
        data: { status: 'DISPATCHED' },
      });
    }
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  it('rotates refresh tokens, rejects tampering, and revokes access on logout', async () => {
    const login = await auth.login({
      email: learner.email,
      password: 'TestPassword123',
    });
    expect((await auth.authenticate('Bearer ' + login.accessToken)).id).toBe(
      learner.id,
    );
    const parts = login.accessToken.split('.');
    parts[1] = Buffer.from(
      JSON.stringify({ sub: admin.id, sid: randomUUID(), exp: Date.now() }),
    ).toString('base64url');
    await expect(auth.getProfileFromToken(parts.join('.'))).rejects.toThrow();
    const refreshed = await auth.refresh({ refreshToken: login.refreshToken });
    await expect(
      auth.refresh({ refreshToken: login.refreshToken }),
    ).rejects.toThrow();
    await auth.logout('Bearer ' + refreshed.accessToken);
    await expect(
      auth.getProfileFromToken(refreshed.accessToken),
    ).rejects.toThrow();
  });

  it('starts one attempt under a concurrent double click and protects draft versions', async () => {
    const starts = await Promise.all([
      submissions.start(assignmentId, learner),
      submissions.start(assignmentId, learner),
    ]);
    expect(starts[0].id).toBe(starts[1].id);
    attemptId = starts[0].id;
    const draft = await submissions.draft(
      attemptId,
      { lockVersion: 0, payload: { writingText: 'draft' } },
      learner,
    );
    expect(draft!.lockVersion).toBe(1);
    await expect(
      submissions.draft(attemptId, { lockVersion: 0, payload: {} }, learner),
    ).rejects.toThrow();
    await expect(
      submissions.draft(attemptId, { lockVersion: 1, payload: {} }, other),
    ).rejects.toThrow();
  });

  it('atomically creates one revision and run for concurrent repeated submissions', async () => {
    const body = {
      attemptId,
      writingText:
        'Cities need better public transport.\n\nInvestment reduces congestion.',
    };
    const results = await Promise.all([
      submissions.submitAssignment(assignmentId, body, learner),
      submissions.submitAssignment(assignmentId, body, learner),
    ]);
    expect(results[0].revisionId).toBe(results[1].revisionId);
    revisionId = results[0].revisionId;
    reviewId = results[0].reviewCaseId!;
    expect(await db.submissionRevision.count({ where: { attemptId } })).toBe(1);
    expect(await db.gradingRun.count({ where: { revisionId } })).toBe(1);
    expect(
      await db.outboxEvent.count({
        where: { aggregateId: results[0].gradingRunId! },
      }),
    ).toBe(1);
    await expect(
      submissions.getSubmissionById(revisionId, other),
    ).rejects.toThrow();
    await expect(
      grading.getGradingRunStatus(results[0].gradingRunId!, other),
    ).rejects.toThrow();
  });

  it('persists valid AI output but does not publish a graded assignment or update skills', async () => {
    provider.evaluate.mockResolvedValue({
      summary: 'AI test output',
      criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
        code,
        score: 6,
        explanation: 'Test rationale',
      })),
      findings: [],
    });
    await worker.tick();
    expect(await db.aiResult.count({ where: { revisionId } })).toBe(1);
    expect(
      (await grading.getAssessmentSubmission(revisionId, learner)).assessments,
    ).toHaveLength(0);
    const profile = await recommendations.getLearnerSkills(learner);
    expect(
      profile.skills.find((s) => s.skillId === skillId)?.strength,
    ).toBeNull();
  });

  it('allows only one reviewer to claim, refuses admin grading and rejects stale confirmations', async () => {
    await expect(reviews.claimSubmission(reviewId, admin)).rejects.toThrow();
    const claims = await Promise.allSettled([
      reviews.claimSubmission(reviewId, teacher),
      reviews.claimSubmission(reviewId, teacher2),
    ]);
    expect(claims.filter((c) => c.status === 'fulfilled')).toHaveLength(1);
    const claimed = await db.reviewCase.findUniqueOrThrow({
      where: { id: reviewId },
    });
    const winner = claimed.assigneeId === teacher.id ? teacher : teacher2;
    const body = {
      lockVersion: claimed.lockVersion,
      reason: 'Teacher verified',
      summary: 'Official test feedback',
      criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
        code,
        score: 5,
        explanation: 'Teacher rationale',
      })),
      observations: [
        {
          skillId,
          outcome: 'NOT_MET',
          rationale: 'Insufficient development in this response',
        },
      ],
    };
    await expect(
      reviews.confirmReview(reviewId, { ...body, lockVersion: 0 }, winner),
    ).rejects.toThrow();
    const result = await reviews.confirmReview(reviewId, body, winner);
    acceptedId = result.acceptedAssessment.id;
    expect(result.acceptedAssessment.isCurrent).toBe(true);
    expect(
      (await grading.getAssessmentSubmission(revisionId, learner)).isOfficial,
    ).toBe(true);
    expect(await db.aiResult.count({ where: { revisionId } })).toBe(1);
    await expect(
      reviews.confirmReview(reviewId, body, winner),
    ).rejects.toThrow();
  });

  it('uses only accepted observations and persists explainable recommendations', async () => {
    const profile = await recommendations.getLearnerSkills(learner);
    expect(profile.skills.find((s) => s.skillId === skillId)).toMatchObject({
      strength: 0,
      evidenceCount: 1,
    });
    const result = await recommendations.getRecommendations(learner);
    expect(result.recommendedActivities.length).toBeGreaterThan(0);
    expect(result.recommendedActivities[0].reasonCode).toBe(
      'ACCEPTED_EVIDENCE_GAP',
    );
    expect(
      await db.recommendationRun.count({ where: { id: result.runId } }),
    ).toBe(1);
    const unknown = await recommendations.getLearnerSkills(other);
    expect(
      unknown.skills.find((s) => s.skillId === skillId)?.strength,
    ).toBeNull();
  });

  it('persists appeals, enforces ownership and retains the current score while pending', async () => {
    await expect(
      reviews.createAppeal(acceptedId, { reason: 'Not my result' }, other),
    ).rejects.toThrow();
    const appeal = await reviews.createAppeal(
      acceptedId,
      { reason: 'Please recheck the examples' },
      learner,
    );
    expect(appeal.status).toBe('PENDING');
    await expect(
      reviews.createAppeal(acceptedId, { reason: 'Again' }, learner),
    ).rejects.toThrow();
    expect(
      (
        await db.acceptedAssessment.findUniqueOrThrow({
          where: { id: acceptedId },
        })
      ).isCurrent,
    ).toBe(true);
  });

  it('rejects fabricated evidence without creating an assessment result', async () => {
    const appeal = await db.appeal.findFirstOrThrow({ where: { acceptedId } });
    const claimed = await reviews.claimSubmission(
      appeal.reviewCaseId!,
      teacher,
    );
    const before = await db.assessmentResult.count({ where: { revisionId } });
    await expect(
      reviews.confirmReview(
        claimed!.id,
        {
          lockVersion: claimed!.lockVersion,
          reason: 'Test',
          summary: 'Test',
          criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
            code,
            score: 6,
            explanation: 'Test',
          })),
          findings: [
            {
              code: 'CC',
              kind: 'LOCAL',
              explanation: 'Test',
              anchors: [
                { paragraphId: randomUUID(), exactQuote: 'not present' },
              ],
            },
          ],
        },
        teacher,
      ),
    ).rejects.toThrow();
    expect(await db.assessmentResult.count({ where: { revisionId } })).toBe(
      before,
    );
  });

  it('preserves old publication until a replacement is published and prevents revision double counting', async () => {
    const pending = await db.appeal.findFirstOrThrow({ where: { acceptedId } });
    const claimed = await db.reviewCase.findUniqueOrThrow({
      where: { id: pending.reviewCaseId! },
    });
    const confirmed = await reviews.confirmReview(
      claimed.id,
      {
        lockVersion: claimed.lockVersion,
        reason: 'Accepted appeal',
        summary: 'Updated',
        criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
          code,
          score: 6,
          explanation: 'Updated rationale',
        })),
        observations: [
          { skillId, outcome: 'MET', rationale: 'Examples are sufficient' },
        ],
      },
      teacher,
    );
    expect(confirmed.acceptedAssessment.supersedesId).toBe(acceptedId);
    expect(
      (
        await db.acceptedAssessment.findUniqueOrThrow({
          where: { id: acceptedId },
        })
      ).isCurrent,
    ).toBe(false);
    const profile = await recommendations.getLearnerSkills(learner);
    expect(profile.skills.find((s) => s.skillId === skillId)).toMatchObject({
      strength: 1,
      evidenceCount: 1,
    });
  });

  it('grades objective responses from the pinned answer key, including unanswered questions', async () => {
    const fixtureCourse = '26102026-0000-4000-8000-000000000001';
    const fixtureAssignment = '26102026-0000-4000-8000-000000000070';
    await courses.enrollCourse(fixtureCourse, learner);
    const attempt = await submissions.start(fixtureAssignment, learner);
    const receipt = await submissions.submitAssignment(
      fixtureAssignment,
      { attemptId: attempt.id, itemResponses: [] },
      learner,
    );
    expect(receipt.status).toBe('QUEUED');
    await worker.tick();
    const response = await grading.getAssessmentSubmission(
      receipt.revisionId,
      learner,
    );
    expect(response.isOfficial).toBe(true);
    expect(response.assessments[0].overallScore?.toNumber()).toBe(0);
    expect(response.assessments[0].answerKeyResult?.questionMarks).toHaveLength(
      2,
    );
    await worker.tick();
    expect(
      await db.assessmentResult.count({
        where: { revisionId: receipt.revisionId },
      }),
    ).toBe(1);
  });

  it('keeps drafts away from learners, deletes them cleanly, and publishes them once', async () => {
    const skill = await db.skill.create({
      data: {
        code: 'READ_DRAFT_' + suffix,
        name: 'Skimming',
        skillArea: 'READING',
        observableDefinition: 'Finds the main idea',
        status: 'PUBLISHED',
      },
    });
    const course = await courses.create(
      {
        title: 'Draft workflow',
        description: 'Draft workflow',
        completionPolicyJson: { mode: 'ALL_REQUIRED_ITEMS' },
      },
      teacher,
    );
    await db.course.update({
      where: { id: course.id },
      data: { status: 'PUBLISHED' },
    });
    await db.enrollment.create({
      data: { courseId: course.id, learnerId: learner.id, status: 'ACTIVE' },
    });
    const notices = () =>
      db.notification.count({
        where: {
          recipientId: learner.id,
          navigationPath: { startsWith: `/courses/${course.id}/` },
        },
      });
    const quizzes = new QuizAuthoringService(db, access);
    const body = {
      title: 'Draft quiz',
      status: 'DRAFT',
      skillArea: 'READING',
      promptText: 'Passage',
      instructions: 'Answer.',
      skillIds: [skill.id],
      questions: [
        {
          type: 'SINGLE_CHOICE',
          prompt: `Draft question ${suffix}`,
          options: [
            { text: 'A', correct: true },
            { text: 'B', correct: false },
          ],
        },
        { type: 'SHORT_ANSWER', prompt: 'Short', acceptedAnswers: ['a'] },
      ],
    };
    const settings = {
      title: 'Draft assignment',
      status: 'DRAFT',
      mode: 'PRACTICE',
      releasePolicyJson: { releaseMode: 'IMMEDIATE' },
    };
    const quiz = await quizzes.create(course.id, body, teacher);
    const draft = await author.assignment(
      course.id,
      { ...settings, activityVersionId: quiz.activityVersionId },
      teacher,
    );
    expect(await notices()).toBe(0);
    expect((await courses.findOne(course.id, learner)).learningItems).toEqual(
      [],
    );
    expect(await courses.assignments(course.id, learner)).toEqual([]);
    await expect(
      submissions.start(draft.assignmentId, learner),
    ).rejects.toThrow();

    // A draft assignment waits for its practice, and keeps it from deletion.
    await expect(
      author.publishVersion(course.id, draft.assignmentId, draft.id, teacher),
    ).rejects.toThrow('Publish the practice');
    await expect(
      author.deleteItem(course.id, quiz.id, teacher),
    ).rejects.toThrow('Delete the assignments');
    await author.deleteVersion(
      course.id,
      draft.assignmentId,
      draft.id,
      teacher,
    );
    expect(
      await db.assignment.count({ where: { id: draft.assignmentId } }),
    ).toBe(0);
    await author.deleteItem(course.id, quiz.id, teacher);
    expect(await db.learningItem.count({ where: { id: quiz.id } })).toBe(0);
    expect(
      await db.question.count({ where: { title: `Draft question ${suffix}` } }),
    ).toBe(0);

    // Publishing the practice and then its assignment opens it to learners.
    const second = await quizzes.create(course.id, body, teacher);
    await author.updateItem(
      course.id,
      second.id,
      { status: 'PUBLISHED' },
      teacher,
    );
    const ready = await author.assignment(
      course.id,
      { ...settings, activityVersionId: second.activityVersionId },
      teacher,
    );
    await author.publishVersion(
      course.id,
      ready.assignmentId,
      ready.id,
      teacher,
    );
    expect(await notices()).toBe(2);
    const attempt = await submissions.start(ready.assignmentId, learner);
    expect(attempt.assignmentVersionId).toBe(ready.id);

    // Learners stay on v1 while v2 is a draft; published content is kept.
    const next = await author.assignment(
      course.id,
      { ...settings, activityVersionId: second.activityVersionId },
      teacher,
      ready.assignmentId,
    );
    const [listed] = await courses.assignments(course.id, learner);
    expect(listed.assignmentVersions[0].id).toBe(ready.id);
    await expect(
      author.assignment(
        course.id,
        { ...settings, activityVersionId: second.activityVersionId },
        teacher,
        ready.assignmentId,
      ),
    ).rejects.toThrow('already has a draft');
    await author.deleteVersion(course.id, ready.assignmentId, next.id, teacher);
    await expect(
      author.deleteVersion(course.id, ready.assignmentId, ready.id, teacher),
    ).rejects.toThrow('already published');
    await expect(
      author.deleteItem(course.id, second.id, teacher),
    ).rejects.toThrow('Only drafts');
  });

  it('stores lesson PDFs and Listening audio and opens them only to their readers', async () => {
    const files = new FilesService(db);
    const upload = (name: string, content: string, actor = teacher) =>
      files.upload(
        {
          buffer: Buffer.from(content, 'latin1'),
          originalname: name,
          size: content.length,
        },
        actor,
      );
    await expect(upload('page.pdf', '<script>')).rejects.toThrow('Only PDF');
    const skill = await db.skill.create({
      data: {
        code: 'LISTEN_' + suffix,
        name: 'Listening for names',
        skillArea: 'LISTENING',
        observableDefinition: 'Writes down spelled names',
        status: 'PUBLISHED',
      },
    });
    const course = await courses.create(
      {
        title: 'Files',
        description: 'Files',
        completionPolicyJson: { mode: 'ALL_REQUIRED_ITEMS' },
      },
      teacher,
    );
    await db.course.update({
      where: { id: course.id },
      data: { status: 'PUBLISHED' },
    });
    await db.enrollment.create({
      data: { courseId: course.id, learnerId: learner.id, status: 'ACTIVE' },
    });

    // Lesson PDFs follow the links and become readable once published.
    const first = await upload('Từ vựng.pdf', '%PDF-1.7 one');
    const second = await upload('two.pdf', '%PDF-1.7 two');
    const audio = await upload('part1.mp3', 'ID3 recording');
    const foreign = await upload('x.pdf', '%PDF-1.7 x', teacher2);
    const body = { title: 'PDF lesson', contentText: 'Read.', status: 'DRAFT' };
    for (const fileIds of [[foreign.id], [audio.id]])
      await expect(
        author.lesson(course.id, { ...body, fileIds }, teacher),
      ).rejects.toThrow('Attach PDF files');
    const lesson = await author.lesson(
      course.id,
      { ...body, links: ['https://youtu.be/one'], fileIds: [first.id] },
      teacher,
    );
    expect((await files.read(first.id, teacher)).data.toString()).toBe(
      '%PDF-1.7 one',
    );
    await expect(files.read(first.id, learner)).rejects.toThrow('not found');
    await author.updateItem(
      course.id,
      lesson.id,
      { status: 'PUBLISHED', fileIds: [second.id, first.id] },
      teacher,
    );
    const opened = await courses.lesson(course.id, lesson.id, learner);
    expect(
      opened.lessonMaterials.map((m) => [
        m.position,
        m.kind,
        m.fileAsset?.originalName ?? null,
      ]),
    ).toEqual([
      [1, 'TEXT', null],
      [2, 'URL', null],
      [3, 'FILE', 'two.pdf'],
      [4, 'FILE', 'Từ vựng.pdf'],
    ]);
    expect(JSON.stringify(opened)).toContain('"byteSize":12');
    expect((await files.read(first.id, learner)).name).toBe('Từ vựng.pdf');
    await expect(files.read(first.id, other)).rejects.toThrow('not found');
    await expect(files.read(first.id, teacher2)).rejects.toThrow('not found');

    // Removing a PDF from the lesson deletes the stored file.
    const stored = readdirSync(storage).length;
    await author.updateItem(
      course.id,
      lesson.id,
      { fileIds: [first.id] },
      teacher,
    );
    expect(readdirSync(storage)).toHaveLength(stored - 1);
    expect(await db.fileAsset.count({ where: { id: second.id } })).toBe(0);

    // Listening quizzes need audio; the transcript waits for the submission.
    const quizzes = new QuizAuthoringService(db, access);
    const quizBody = {
      title: 'Listening quiz',
      skillArea: 'LISTENING',
      promptText: 'My name is Kelly.',
      instructions: 'Listen.',
      skillIds: [skill.id],
      questions: [
        { type: 'SHORT_ANSWER', prompt: 'Surname', acceptedAnswers: ['Kelly'] },
        { type: 'SHORT_ANSWER', prompt: 'Name?', acceptedAnswers: ['Kelly'] },
      ],
    };
    await expect(quizzes.create(course.id, quizBody, teacher)).rejects.toThrow(
      'Upload the audio',
    );
    await expect(
      quizzes.create(
        course.id,
        { ...quizBody, audioFileId: first.id },
        teacher,
      ),
    ).rejects.toThrow('Attach an audio file');
    const draftAudio = await upload('draft.mp3', 'ID3 draft');
    const draft = await quizzes.create(
      course.id,
      { ...quizBody, status: 'DRAFT', audioFileId: draftAudio.id },
      teacher,
    );
    await author.deleteItem(course.id, draft.id, teacher);
    expect(await db.fileAsset.count({ where: { id: draftAudio.id } })).toBe(0);
    const quiz = await quizzes.create(
      course.id,
      { ...quizBody, audioFileId: audio.id },
      teacher,
    );
    const version = await author.assignment(
      course.id,
      {
        title: 'Listening quiz',
        activityVersionId: quiz.activityVersionId,
        mode: 'PRACTICE',
        releasePolicyJson: { releaseMode: 'IMMEDIATE' },
      },
      teacher,
    );
    await expect(files.read(audio.id, learner)).rejects.toThrow('not found');
    const attempt = await submissions.start(version.assignmentId, learner);
    expect((await files.read(audio.id, learner)).mimeType).toBe('audio/mpeg');
    await expect(files.read(audio.id, other)).rejects.toThrow('not found');
    const activity = async (actor: Actor) =>
      (await submissions.attempt(attempt.id, actor)).assignmentVersion
        .activityVersion;
    const answering = await activity(learner);
    expect(answering).toMatchObject({
      promptText: null,
      transcriptLocked: true,
      audio: { id: audio.id },
      skillArea: 'LISTENING',
    });
    expect(JSON.stringify(answering)).not.toContain('Kelly');
    expect((await activity(teacher)).promptText).toContain('Kelly');
    await submissions.submitAssignment(
      version.assignmentId,
      {
        attemptId: attempt.id,
        itemResponses: answering.assessmentItems.map((item) => ({
          assessmentItemId: item.id,
          textAnswer: 'Kelly',
        })),
      },
      learner,
    );
    expect(await activity(learner)).toMatchObject({
      promptText: 'My name is Kelly.',
      transcriptLocked: false,
    });
    await worker.tick(); // Later tests expect an empty grading queue.
  });

  it('grades an instructor-authored quiz from its own answer key and notifies learners', async () => {
    const readingSkill = await db.skill.create({
      data: {
        code: 'READ_' + suffix,
        name: 'Scanning for detail',
        skillArea: 'READING',
        observableDefinition: 'Finds specific information',
        status: 'PUBLISHED',
      },
    });
    const quizzes = new QuizAuthoringService(db, access);
    const quiz = await quizzes.create(
      courseId,
      {
        title: 'Authored reading quiz',
        position: 40,
        skillArea: 'READING',
        promptText: 'The museum opens at 10 a.m. Tickets cost 5 pounds.',
        instructions: 'Answer all questions.',
        skillIds: [readingSkill.id],
        questions: [
          {
            type: 'SINGLE_CHOICE',
            prompt: 'When does the museum open?',
            options: [
              { text: '9 a.m.', correct: false },
              { text: '10 a.m.', correct: true },
            ],
          },
          {
            type: 'MULTIPLE_CHOICE',
            prompt: 'Which facts are stated?',
            marks: 2,
            options: [
              { text: 'Opening time', correct: true },
              { text: 'Ticket price', correct: true },
              { text: 'Closing time', correct: false },
            ],
          },
          {
            type: 'SHORT_ANSWER',
            prompt: 'How much is a ticket (in pounds)?',
            acceptedAnswers: ['5', 'five'],
            maxWords: 1,
          },
        ],
      },
      teacher,
    );
    expect(quiz).toMatchObject({ questionCount: 3, maxScore: 4 });
    expect(
      await db.notification.count({
        where: {
          recipientId: learner.id,
          dedupeKey: `NEW_CONTENT:${quiz.id}:${learner.id}`,
        },
      }),
    ).toBe(1);
    const version = await author.assignment(
      courseId,
      {
        title: 'Authored reading quiz',
        activityVersionId: quiz.activityVersionId,
        mode: 'GRADED',
        maxAttempts: 2,
        releasePolicyJson: { releaseMode: 'IMMEDIATE' },
      },
      teacher,
    );
    const attempt = await submissions.start(version.assignmentId, learner);
    const items = await db.assessmentItem.findMany({
      where: { activityVersionId: quiz.activityVersionId },
      include: {
        questionVersion: {
          include: { questionOptions: { orderBy: { position: 'asc' } } },
        },
      },
      orderBy: { position: 'asc' },
    });
    const option = (index: number, code: string) =>
      items[index].questionVersion.questionOptions.find(
        (o) => o.optionCode === code,
      )!.id;
    const receipt = await submissions.submitAssignment(
      version.assignmentId,
      {
        attemptId: attempt.id,
        itemResponses: [
          { assessmentItemId: items[0].id, optionIds: [option(0, 'B')] },
          // Only one of the two correct options: no partial credit.
          { assessmentItemId: items[1].id, optionIds: [option(1, 'A')] },
          { assessmentItemId: items[2].id, textAnswer: ' FIVE ' },
        ],
      },
      learner,
    );
    await worker.tick();
    const result = await grading.getAssessmentSubmission(
      receipt.revisionId,
      learner,
    );
    expect(result.assessments[0].overallScore?.toNumber()).toBe(2);
    expect(result.assessments[0].answerKeyResult?.questionMarks).toHaveLength(
      3,
    );
  });

  it('rejects cross-question option IDs without creating a revision', async () => {
    const fixtureAssignment = '26102026-0000-4000-8000-000000000070';
    const attempt = await submissions.start(fixtureAssignment, learner);
    const item = await db.assessmentItem.findFirstOrThrow({
      where: { activityVersionId: attempt.activityVersionId },
    });
    await expect(
      submissions.submitAssignment(
        fixtureAssignment,
        {
          attemptId: attempt.id,
          itemResponses: [
            { assessmentItemId: item.id, optionIds: [randomUUID()] },
          ],
        },
        learner,
      ),
    ).rejects.toThrow();
    expect(
      await db.submissionRevision.count({ where: { attemptId: attempt.id } }),
    ).toBe(0);
  });

  it('persists invalid AI attempts without fabricated results and does not overwrite teacher decisions', async () => {
    const requestKey = randomUUID();
    const first = await grading.requestRegrade(
      revisionId,
      { requestKey },
      teacher,
    );
    expect(
      (await grading.requestRegrade(revisionId, { requestKey }, teacher)).id,
    ).toBe(first.id);
    provider.evaluate.mockResolvedValue({
      summary: 'Incomplete schema',
      criteria: [],
    });
    await worker.tick();
    expect(
      (await db.gradingRun.findUniqueOrThrow({ where: { id: first.id } }))
        .status,
    ).toBe('FAILED');
    expect(await db.aiResult.count({ where: { gradingRunId: first.id } })).toBe(
      0,
    );
    expect(
      (
        await db.providerAttempt.findFirstOrThrow({
          where: { gradingRunId: first.id },
        })
      ).status,
    ).toBe('INVALID');
    const profile = await recommendations.getLearnerSkills(learner);
    expect(profile.skills.find((s) => s.skillId === skillId)).toMatchObject({
      strength: 1,
      evidenceCount: 1,
    });
  });

  it('keeps scheduled grades private until publication, then exposes evidence', async () => {
    const original = await db.assignmentVersion.findFirstOrThrow({
      where: { assignmentId },
    });
    const scheduled = await author.assignment(
      courseId,
      {
        title: 'Scheduled writing',
        activityVersionId: original.activityVersionId,
        rubricVersionId: rubricId,
        mode: 'GRADED',
        maxRevisions: 1,
        releasePolicyJson: {
          releaseMode: 'SCHEDULED',
          releaseAt: new Date(Date.now() + 86400000).toISOString(),
        },
      },
      teacher,
    );
    const attempt = await submissions.start(scheduled.assignmentId, other);
    const receipt = await submissions.submitAssignment(
      scheduled.assignmentId,
      { attemptId: attempt.id, writingText: 'A scheduled response.' },
      other,
    );
    const claim = await reviews.claimSubmission(receipt.reviewCaseId!, teacher);
    const confirmed = await reviews.confirmReview(
      claim!.id,
      {
        lockVersion: claim!.lockVersion,
        reason: 'Test publication',
        summary: 'Test',
        criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
          code,
          score: 7,
          explanation: 'Test',
        })),
        observations: [{ skillId, outcome: 'MET', rationale: 'Test' }],
      },
      teacher,
    );
    expect(confirmed.acceptedAssessment.isCurrent).toBe(false);
    expect(
      (await grading.getAssessmentSubmission(receipt.revisionId, other))
        .assessments,
    ).toHaveLength(0);
    expect(
      (await recommendations.getLearnerSkills(other)).skills.find(
        (s) => s.skillId === skillId,
      )?.strength,
    ).toBeNull();
    await db.acceptedAssessment.update({
      where: { id: confirmed.acceptedAssessment.id },
      data: { releaseAfter: new Date(Date.now() - 1000) },
    });
    await publication.publishDue();
    expect(
      (await grading.getAssessmentSubmission(receipt.revisionId, other))
        .isOfficial,
    ).toBe(true);
    expect(
      (await recommendations.getLearnerSkills(other)).skills.find(
        (s) => s.skillId === skillId,
      )?.strength,
    ).toBe(1);
  });

  it('routes Speaking to teacher review and refuses an audio asset owned by somebody else', async () => {
    const speakingSkill = await db.skill.create({
      data: {
        code: 'SPEAK_' + suffix,
        name: 'Fluency',
        skillArea: 'SPEAKING',
        observableDefinition: 'Test',
        status: 'PUBLISHED',
      },
    });
    const config = new GradingConfigService(db, access);
    const rubric = await config.rubric(
      {
        rubricCode: 'SPEAK_' + suffix,
        versionNo: 1,
        title: 'Speaking',
        taskType: 'SPEAKING',
        criteria: ['FC', 'LR', 'GRA', 'PR'].map((code) => ({
          code,
          name: code,
          definition: 'Test',
        })),
      },
      teacher,
    );
    const activity = await author.activity(
      courseId,
      {
        title: 'Speaking',
        skillArea: 'SPEAKING',
        promptText: 'Describe a place.',
        instructions: 'Speak.',
        difficulty: 1,
        expectedMinutes: 3,
        position: 2,
        skillIds: [speakingSkill.id],
      },
      teacher,
    );
    const assignment = await author.assignment(
      courseId,
      {
        title: 'Speaking',
        activityVersionId: activity.practiceActivity!.activityVersions[0].id,
        rubricVersionId: rubric.id,
        mode: 'GRADED',
        releasePolicyJson: { releaseMode: 'IMMEDIATE' },
      },
      teacher,
    );
    const attempt = await submissions.start(assignment.assignmentId, learner);
    const asset = await db.fileAsset.create({
      data: {
        ownerId: other.id,
        storageKey: 'test/' + suffix,
        originalName: 'test.wav',
        mimeType: 'audio/wav',
        byteSize: 100,
        contentHash: 'test',
      },
    });
    await expect(
      submissions.submitAssignment(
        assignment.assignmentId,
        { attemptId: attempt.id, audioAssetId: asset.id },
        learner,
      ),
    ).rejects.toThrow();
    const owned = await db.fileAsset.create({
      data: {
        ownerId: learner.id,
        storageKey: 'test/owned/' + suffix,
        originalName: 'test.wav',
        mimeType: 'audio/wav',
        byteSize: 100,
        contentHash: 'test',
      },
    });
    const receipt = await submissions.submitAssignment(
      assignment.assignmentId,
      { attemptId: attempt.id, audioAssetId: owned.id },
      learner,
    );
    expect(receipt.status).toBe('AWAITING_REVIEW');
    expect(receipt.gradingRunId).toBeNull();
    expect(
      await db.gradingRun.count({ where: { revisionId: receipt.revisionId } }),
    ).toBe(0);
  });

  describe('durable worker failure demonstrations', () => {
    const essay = Array.from(
      { length: 15 },
      () =>
        'Reliable public transport connects people with employment and education.',
    ).join(' ');

    const validAssessment = (score = 6) => ({
      summary: 'Integration provider output, not a real IELTS assessment.',
      criteria: ['TR', 'CC', 'LR', 'GRA'].map((code) => ({
        code,
        score,
        explanation: 'Controlled integration-test rationale.',
      })),
      findings: [
        {
          code: 'TR',
          kind: 'GLOBAL',
          skillId,
          explanation: 'The response develops the public transport argument.',
          anchors: [],
        },
      ],
    });

    async function practiceSubmission(text = essay) {
      const original = await db.assignmentVersion.findFirstOrThrow({
        where: { assignmentId },
        orderBy: { versionNo: 'asc' },
      });
      const assignment = await author.assignment(
        courseId,
        {
          title: 'Failure demonstration ' + randomUUID(),
          activityVersionId: original.activityVersionId,
          rubricVersionId: rubricId,
          mode: 'PRACTICE',
          maxAttempts: 1,
          maxRevisions: 1,
          releasePolicyJson: { releaseMode: 'IMMEDIATE' },
        },
        teacher,
      );
      const attempt = await submissions.start(assignment.assignmentId, learner);
      const receipt = await submissions.submitAssignment(
        assignment.assignmentId,
        { attemptId: attempt.id, writingText: text },
        learner,
      );
      if (!receipt.gradingRunId)
        throw new Error(
          'Failure demonstration requires a configured grading run',
        );
      return { ...receipt, gradingRunId: receipt.gradingRunId };
    }

    beforeEach(async () => {
      provider.evaluate.mockReset().mockResolvedValue(validAssessment());
      // Earlier scenarios may leave a scheduled assignment's AI work queued.
      // Drain eligible work before creating each new failure-specific fixture.
      for (let count = 0; count < 20; count++) {
        const ready = await db.gradingRun.count({
          where: {
            revision: {
              attempt: { learnerId: { in: [learner.id, other.id] } },
            },
            OR: [
              {
                status: 'QUEUED',
                OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }],
              },
              { status: 'RUNNING', leaseUntil: { lte: new Date() } },
            ],
          },
        });
        if (!ready) break;
        await worker.tick();
        if (count === 19) throw new Error('Fixture work did not drain');
      }
      provider.evaluate.mockClear();
    }, 20000);

    it('retries a transient provider error with a fresh lease and persists exactly one final result', async () => {
      const receipt = await practiceSubmission();
      const runningStates: {
        status: string;
        attempts: number;
        processingToken: string | null;
        leaseUntil: Date | null;
      }[] = [];
      provider.evaluate
        .mockImplementationOnce(async () => {
          runningStates.push(
            await db.gradingRun.findUniqueOrThrow({
              where: { id: receipt.gradingRunId },
            }),
          );
          throw new ProviderFailure('HTTP_503', true, {
            providerRequestId: 'controlled-transient-error',
          });
        })
        .mockImplementationOnce(async () => {
          runningStates.push(
            await db.gradingRun.findUniqueOrThrow({
              where: { id: receipt.gradingRunId },
            }),
          );
          return validAssessment();
        });

      await worker.tick();
      const waiting = await db.gradingRun.findUniqueOrThrow({
        where: { id: receipt.gradingRunId },
      });
      expect(waiting).toMatchObject({
        status: 'QUEUED',
        attempts: 1,
        processingToken: null,
        errorCode: 'HTTP_503',
        completedAt: null,
      });
      expect(waiting.leaseUntil!.getTime()).toBeGreaterThan(Date.now());
      expect(
        await db.aiResult.count({
          where: { gradingRunId: receipt.gradingRunId },
        }),
      ).toBe(0);
      expect(
        await db.providerAttempt.findFirstOrThrow({
          where: { gradingRunId: receipt.gradingRunId },
        }),
      ).toMatchObject({
        attemptNo: 1,
        status: 'ERROR',
        providerRequestId: 'controlled-transient-error',
      });
      expect(
        await db.outboxEvent.findFirstOrThrow({
          where: {
            aggregateId: receipt.gradingRunId,
            eventType: 'GradeRequested',
          },
        }),
      ).toMatchObject({ status: 'PENDING' });

      // Simulate expiry of the retry delay without sleeping or altering any normal DB.
      await db.gradingRun.update({
        where: { id: receipt.gradingRunId },
        data: { leaseUntil: new Date(Date.now() - 1000) },
      });
      await worker.tick();
      const completed = await db.gradingRun.findUniqueOrThrow({
        where: { id: receipt.gradingRunId },
      });
      expect(completed).toMatchObject({
        status: 'COMPLETED',
        attempts: 2,
        processingToken: null,
        leaseUntil: null,
        errorCode: null,
      });
      expect(
        runningStates.map((state) => [state.status, state.attempts]),
      ).toEqual([
        ['RUNNING', 1],
        ['RUNNING', 2],
      ]);
      expect(
        runningStates.every(
          (state) => state.processingToken && state.leaseUntil,
        ),
      ).toBe(true);
      expect(runningStates[0].processingToken).not.toBe(
        runningStates[1].processingToken,
      );
      expect(
        await db.providerAttempt.findMany({
          where: { gradingRunId: receipt.gradingRunId },
          orderBy: { attemptNo: 'asc' },
        }),
      ).toMatchObject([
        { attemptNo: 1, status: 'ERROR' },
        { attemptNo: 2, status: 'SUCCESS' },
      ]);
      expect(
        await db.aiResult.count({
          where: { gradingRunId: receipt.gradingRunId },
        }),
      ).toBe(1);
      expect(
        await db.submissionRevision.count({
          where: { attemptId: receipt.attemptId },
        }),
      ).toBe(1);
      expect(
        await db.acceptedAssessment.count({
          where: { revisionId: receipt.revisionId },
        }),
      ).toBe(0);
    }, 20000);

    it('recovers an expired RUNNING lease and rejects the old worker response after a new worker finishes', async () => {
      const receipt = await practiceSubmission();
      let releaseOldResponse!: (value: unknown) => void;
      let notifyStarted!: () => void;
      const oldResponse = new Promise<unknown>((resolve) => {
        releaseOldResponse = resolve;
      });
      const started = new Promise<void>((resolve) => {
        notifyStarted = resolve;
      });
      provider.evaluate.mockImplementationOnce(() => {
        notifyStarted();
        return oldResponse;
      });
      const oldTick = worker.tick();
      try {
        await Promise.race([
          started,
          oldTick.then(() => {
            throw new Error('Old worker did not reach its provider call');
          }),
        ]);
        const abandoned = await db.gradingRun.findUniqueOrThrow({
          where: { id: receipt.gradingRunId },
        });
        expect(abandoned).toMatchObject({ status: 'RUNNING', attempts: 1 });
        expect(abandoned.processingToken).not.toBeNull();
        await db.gradingRun.update({
          where: { id: receipt.gradingRunId },
          data: { leaseUntil: new Date(Date.now() - 1000) },
        });

        const recoveryProvider = {
          evaluate: vi.fn().mockResolvedValue(validAssessment(6)),
        };
        const recoveryWorker = new GradingWorker(
          db,
          grading,
          recoveryProvider as unknown as GradingProvider,
          publication,
        );
        await recoveryWorker.tick();
        expect(recoveryProvider.evaluate).toHaveBeenCalledTimes(1);
        expect(
          await db.gradingRun.findUniqueOrThrow({
            where: { id: receipt.gradingRunId },
          }),
        ).toMatchObject({
          status: 'COMPLETED',
          attempts: 2,
          processingToken: null,
          leaseUntil: null,
        });
      } finally {
        // A late conflicting score must not overwrite the recovered worker result.
        releaseOldResponse(validAssessment(9));
        await oldTick;
      }
      const ai = await db.aiResult.findUniqueOrThrow({
        where: { gradingRunId: receipt.gradingRunId },
        include: { assessmentResult: true },
      });
      expect(ai.assessmentResult.overallScore?.toNumber()).toBe(6);
      expect(
        await db.assessmentResult.count({
          where: { revisionId: receipt.revisionId, kind: 'AI' },
        }),
      ).toBe(1);
      expect(
        await db.providerAttempt.findMany({
          where: { gradingRunId: receipt.gradingRunId },
        }),
      ).toMatchObject([{ attemptNo: 2, status: 'SUCCESS' }]);
      expect(
        await db.reviewCase.count({
          where: { revisionId: receipt.revisionId },
        }),
      ).toBe(0);
    }, 20000);

    it.each(['PENDING', 'MISSING'] as const)(
      'reconciles %s outbox dispatch from the durable grading run without duplicating results',
      async (state) => {
        const receipt = await practiceSubmission();
        const event = await db.outboxEvent.findFirstOrThrow({
          where: {
            aggregateId: receipt.gradingRunId,
            eventType: 'GradeRequested',
          },
        });
        expect(event.status).toBe('PENDING');
        if (state === 'MISSING')
          await db.outboxEvent.delete({ where: { id: event.id } });

        await worker.tick();
        await worker.tick();
        expect(provider.evaluate).toHaveBeenCalledTimes(1);
        expect(
          await db.gradingRun.findUniqueOrThrow({
            where: { id: receipt.gradingRunId },
          }),
        ).toMatchObject({ status: 'COMPLETED', attempts: 1 });
        expect(
          await db.aiResult.count({
            where: { gradingRunId: receipt.gradingRunId },
          }),
        ).toBe(1);
        expect(
          await db.submissionRevision.count({
            where: { attemptId: receipt.attemptId },
          }),
        ).toBe(1);
        if (state === 'PENDING') {
          expect(
            await db.outboxEvent.findUniqueOrThrow({ where: { id: event.id } }),
          ).toMatchObject({ status: 'DISPATCHED', attempts: 1 });
        } else {
          // The poller reconciles from GradingRun; it does not fabricate an event.
          expect(
            await db.outboxEvent.count({
              where: {
                aggregateId: receipt.gradingRunId,
                eventType: 'GradeRequested',
              },
            }),
          ).toBe(0);
        }
      },
      20000,
    );

    it('keeps valid but flagged PRACTICE AI private, routes teacher review, and creates no accepted evidence', async () => {
      const receipt = await practiceSubmission('A very short response.');
      expect(receipt.reviewCaseId).toBeNull();
      await worker.tick();
      const ai = await db.aiResult.findUniqueOrThrow({
        where: { gradingRunId: receipt.gradingRunId },
      });
      expect(ai.qualityStatus).toBe('FLAGGED');
      expect(ai.validationJson).toMatchObject({
        passed: true,
        reviewRouting: { flags: ['VERY_SHORT_RESPONSE'], status: 'FLAGGED' },
      });
      const review = await db.reviewCase.findFirstOrThrow({
        where: { revisionId: receipt.revisionId },
      });
      expect(review).toMatchObject({
        reasonCode: 'AI_FLAGGED',
        targetRunId: receipt.gradingRunId,
        status: 'PENDING',
      });
      expect(
        (await grading.getAssessmentSubmission(receipt.revisionId, learner))
          .assessments,
      ).toHaveLength(0);
      const teacherView = await reviews.details(review.id, teacher);
      expect(teacherView.revision.assessmentResults).toHaveLength(1);
      expect(teacherView.revision.assessmentResults[0]).toMatchObject({
        kind: 'AI',
        aiResult: { qualityStatus: 'FLAGGED' },
      });
      expect(
        await db.acceptedAssessment.count({
          where: { revisionId: receipt.revisionId },
        }),
      ).toBe(0);
      expect(
        await db.skillEvidence.count({
          where: { accepted: { revisionId: receipt.revisionId } },
        }),
      ).toBe(0);
      await worker.tick();
      expect(
        await db.reviewCase.count({
          where: { revisionId: receipt.revisionId },
        }),
      ).toBe(1);
    }, 20000);
  });
});
