# Database Business Description — IELTS Evaluator Pro

Reference date: **2026-10-24**. Scope: **73 tables** in [`schema.prisma`](../../backend/prisma/schema.prisma), including 5 RAG extension tables.

This document explains why data is created, how tables relate to one another, and what each business flow reads or writes. It describes the design based on the current schema; it does not imply that every API, worker, or rule below has been implemented.

Reference sources:

- [`schema.prisma`](../../backend/prisma/schema.prisma): models, fields, enums, primary keys, unique constraints, and foreign keys.
- [Domain constraints migration](../../backend/prisma/migrations/20261025000000_enforce_domain_constraints/migration.sql): CHECK constraints, partial unique indexes, and triggers applied via Prisma Migrate.
- [`schema-notes.md`](schema-notes.md): schema limitations and service/worker responsibilities.
- Reading, Writing, appeal, profile, and recommendation business examples: used to illustrate relationships; IDs, scores, feedback, and resources are illustrative rather than empirical results.
- [`seed.ts`](../../backend/prisma/seed.ts): minimal initializer with demo accounts, courses, Reading activity, answer key, assignment, and rubric.

## Table of Contents

1. [Purpose and Reading Conventions](#1-purpose-and-reading-conventions)
2. [System-Wide Data Overview](#2-system-wide-data-overview)
3. [Accounts, Permissions, and Files](#3-accounts-permissions-and-files)
4. [Courses, Content, and Progress](#4-courses-content-and-progress)
5. [Activities, Assignments, Attempts, and Responses](#5-activities-assignments-attempts-and-responses)
6. [Rubrics, AI, and Assessment Results](#6-rubrics-ai-and-assessment-results)
7. [Instructor Review, Publication, and Appeals](#7-instructor-review-publication-and-appeals)
8. [Skills and Evidence](#8-skills-and-evidence)
9. [Learner Competency Profile](#9-learner-competency-profile)
10. [Learning Recommendations](#10-learning-recommendations)
11. [Discussions, Notifications, Moderation, and Events](#11-discussions-notifications-moderation-and-events)
12. [RAG and Cited Explanations](#12-rag-and-cited-explanations)
13. [States and Transaction Boundaries](#13-states-and-transaction-boundaries)
14. [Integrity Rules and Current Limitations](#14-integrity-rules-and-current-limitations)
15. [Common Business Query Paths](#15-common-business-query-paths)
16. [Seed Scope and Sample Scenarios](#16-seed-scope-and-sample-scenarios)

## 1. Purpose and Reading Conventions

### 1.1 Questions the Database Must Answer

1. Who is a learner, instructor, or admin? What permissions does that user hold in each course?
2. Which lessons, materials, and practice activities belong to a course? How far has a learner progressed?
3. Which activity version did a learner take, under what assignment conditions, and what did they submit?
4. Did a result come from AI, an instructor, or an answer key? Which rubric, prompt, and configuration were used?
5. Which result is accepted and published? Was it superseded after an appeal?
6. Which submissions support a skill observation? Which sources qualify for profile calculation?
7. Why did the system recommend a lesson or practice activity? Did the learner start an attempt from that recommendation?
8. Which passage in a submission supports a finding, and which reference document does an explanation cite?

### 1.2 Reading Relationships

- **PK — Primary Key:** uniquely identifies a record. Mostly UUIDs; some join tables use composite keys.
- **FK — Foreign Key:** one or more columns referencing another table's key.
- **1–N:** one parent record can be referenced by multiple child records.
- **N–N:** many-to-many relationship, modeled via a join table.
- **0..1:** a related record may not exist yet (e.g., an `Attempt` does not necessarily have a draft).
- **Version:** stored separately to preserve historical context when content or policies change.

Model names like `User` are Prisma names; table names like `APP_USER` are PostgreSQL table names. camelCase column references in this document correspond to Prisma field names and may map to snake_case in the database.

IDs such as `AN`, `C1`, and `AV_R1` in examples are readability aliases, not valid UUID column values. Example tables list only the fields relevant to the explanation, not full creation payloads.

### 1.3 Key Concepts to Distinguish

| Concept | Meaning | Primary Table(s) |
|---|---|---|
| Lesson | Content for reading, watching, listening, and studying | `LearningItem`, `Lesson`, `LessonMaterial` |
| Practice activity | Stable identity of a practice exercise | `LearningItem`, `PracticeActivity` |
| Activity version | Concrete content used for an attempt | `ActivityVersion` |
| Assignment | An instance of organizing an activity within a course | `Assignment` |
| Assignment version | Pinned activity version with deadline, time limit, attempt quota, and release policy | `AssignmentVersion` |
| Attempt | One opportunity for a learner to take an assignment | `Attempt` |
| Draft | In-progress work that can be updated | `AttemptDraft` |
| Submission revision | Immutable content of a single submission within an attempt | `SubmissionRevision` |
| AI grading run | A job to grade one revision with one configuration | `GradingRun` |
| Provider attempt | An actual call to an AI provider, including retries | `ProviderAttempt` |
| Assessment result | Score, feedback, and source of one evaluation | `AssessmentResult` and its subtype table |
| Accepted assessment | Decision to designate a result as official, with release schedule | `AcceptedAssessment` |
| Skill observation | Assessment of a skill within one result | `SkillObservation` |
| Skill evidence | Observation linked to an eligible source for profile calculation | `SkillEvidence` |
| Profile | Aggregated competency snapshot at a point in time | `LearnerProfileVersion`, `LearnerSkillState` |

## 2. System-Wide Data Overview

| Group | Tables | Role |
|---|---:|---|
| Accounts, permissions, and files | 6 | Identity, roles, auth sessions, instructor approval, file metadata |
| Courses, content, and progress | 9 | Course structure, learning items, and enrollment/progress |
| Activities, assignments, attempts, and responses | 16 | Content pinning and traceable learner submissions |
| Rubrics, AI, and assessment results | 15 | Grading criteria, AI invocations, and evaluation outputs |
| Instructor review and publication | 4 | Instructor decisions, official sources, and appeals |
| Skills and evidence | 6 | Linking content, results, and competencies |
| Policies and profiles | 4 | Computing and retaining profile history |
| Recommendations | 2 | Storing recommendation runs and ranked items |
| Interaction and operations | 6 | Discussions, notifications, moderation, events, audit logs |
| RAG extension | 5 | Knowledge documents, chunks, and cited explanations |
| **Total** | **73** | |

The diagram below illustrates the **business flow**, not individual direct foreign keys:

```mermaid
flowchart TD
  A[User and course permissions] --> B[Course and LearningItem]
  B --> C[ActivityVersion and AssignmentVersion]
  C --> D[Attempt and SubmissionRevision]
  D --> E[Answer key, AI, or instructor grading]
  E --> F[AssessmentResult]
  F --> G[AcceptedAssessment]
  F --> H[SkillObservation]
  G --> I[SkillEvidence]
  H --> I
  I --> J[Versioned learner competency profile]
  J --> K[RecommendationRun and RecommendationItem]
  K --> D
```

A submission does not have to pass through every table. Reading can be graded by answer key; Writing uses AI and instructor review; Speaking can be graded directly by an instructor; a learner may read a lesson without creating an `Attempt`.

## 3. Accounts, Permissions, and Files

### 3.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `User` / `APP_USER` | Core account, email, password hash, display name, status, and learning goals | PK `id`; unique `email`. One user has many roles, auth sessions, attempts, and profile versions. |
| `Role` / `ROLE` | Role catalog: `LEARNER`, `INSTRUCTOR`, `ADMIN` | PK `id`; unique `code`; joined to `User` via `UserRole`. |
| `UserRole` / `USER_ROLE` | Records a role granted to a user | Composite PK `(userId, roleId)`; FKs to `User` and `Role`. |
| `AuthSession` / `AUTH_SESSION` | Refresh token session lifecycle, expiration, and revocation time | PK `id`; FK `userId`; stores `refreshTokenHash`, never raw refresh tokens. |
| `InstructorApplication` / `INSTRUCTOR_APPLICATION` | Instructor application and review decision | PK `id`; `applicantId` and `reviewerId` reference `User`; `reviewerId` is nullable while pending. |
| `FileAsset` / `FILE_ASSET` | File metadata: owner, storage key, name, MIME type, size, and hash | PK `id`; FK `ownerId`; unique `storageKey`. Referenced by lesson materials, questions, speaking audio, and RAG documents. |

### 3.2 Account and Instructor Approval Flow

1. Create `User` and assign roles via `UserRole` according to registration policy.
2. An applicant submits an `InstructorApplication` in `PENDING` status.
3. An admin reviews the application, sets `reviewerId`, records `APPROVED`/`REJECTED`, reason, and decision timestamp.
4. If approved, the service grants the `INSTRUCTOR` role per policy. Updating the application does not automatically create `UserRole` without service logic.
5. When an instructor joins a course, create `CourseInstructor` to define course-level authority.

**Example:** Mai is `User.id=MAI`; `UserRole` grants `INSTRUCTOR` to Mai; `CourseInstructor` assigns Mai as `OWNER` of course `C1`. Having the `INSTRUCTOR` role alone does not grant Mai edit access to every course in the system.

### 3.3 Files and Access Control

`FileAsset` manages file metadata only. Actual file bytes live in the configured storage backend; creating a record does not guarantee upload completion. Services must verify ownership, MIME type, size, upload status, and access rights before attaching a file to a lesson or submission.

The schema has no separate resource-ACL or fine-grained permission table. Access is derived from roles, course memberships, ownership, and service-layer rules.

## 4. Courses, Content, and Progress

### 4.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `Course` / `COURSE` | Course metadata, creator, publication status, enrollment openness, and completion policy | PK `id`; FK `creatorId` to `User`; 1–N with chapters, learning items, enrollments, and assignments. |
| `CourseInstructor` / `COURSE_INSTRUCTOR` | Instructor assignment and role within a course | Composite PK `(courseId, instructorId)`; joins `Course`–`User`. |
| `Chapter` / `CHAPTER` | Ordered content grouping within a course | PK `id`; FK `courseId`; unique position per course. |
| `LearningItem` / `LEARNING_ITEM` | Shared item metadata: course, optional chapter, kind, title, status, position | PK `id`; FKs to `Course` and `Chapter`; composite FK ensures chapter belongs to the same course. |
| `Lesson` / `LESSON` | Specialization for a lesson item | PK `id` referencing `LearningItem` with matching ID and `kind`. |
| `PracticeActivity` / `PRACTICE_ACTIVITY` | Specialization for a practice item, including `skillArea` and `responseMode` | PK `id` shared with `LearningItem`; FK `creatorId`; 1–N with `ActivityVersion`. |
| `LessonMaterial` / `LESSON_MATERIAL` | Ordered `TEXT`, `URL`, or `FILE` materials in a lesson | PK `id`; FK `lessonId`; optional FK `fileAssetId` depending on type; unique position per lesson. |
| `Enrollment` / `ENROLLMENT` | Learner enrollment in a course, status, and join/completion timestamps | PK `id`; unique `(learnerId, courseId)`; joins `User`–`Course`. |
| `LessonProgress` / `LESSON_PROGRESS` | Reading/viewing progress for a lesson within an enrollment | Composite PK `(enrollmentId, lessonId)`; FKs to `Enrollment` and `Lesson`; tracks last position and completion timestamp. |

### 4.2 Lesson and Practice Activity Relationships

```mermaid
erDiagram
  Course ||--o{ Chapter : contains
  Course ||--o{ LearningItem : owns
  Chapter o|--o{ LearningItem : groups
  LearningItem ||--o| Lesson : specializes
  LearningItem ||--o| PracticeActivity : specializes
  Lesson ||--o{ LessonMaterial : contains
  User ||--o{ Enrollment : joins
  Course ||--o{ Enrollment : accepts
  Enrollment ||--o{ LessonProgress : tracks
  Lesson ||--o{ LessonProgress : progresses
```

Each `LearningItem` has **exactly one** subtype matching its `kind`. The two `0..1` branches represent separate relations; combined rules forbid an item from being both a lesson and a practice activity, or missing its subtype upon transaction completion.

**Example:** `LearningItem` `LESSON_SUPPORT` has `kind=LESSON` and a `Lesson` with the same ID; `LearningItem` `READING_1` has `kind=PRACTICE` and a `PracticeActivity` with the same ID. Shared metadata like `title` resides on `LearningItem`; `PracticeActivity` adds `skillArea=READING` and `responseMode=OBJECTIVE`.

### 4.3 Content Learning Flow

1. Mai creates `Course`, `Chapter`, and `LearningItem` records with their subtypes.
2. Mai adds `LessonMaterial` or `ActivityVersion` records for `PracticeActivity`.
3. Eligible content transitions to `PUBLISHED` after service validation.
4. An enrolls via `Enrollment` `E1` in `C1`.
5. An studies a lesson; `LessonProgress` references `enrollmentId=E1` and the lesson to store progress.
6. The service evaluates `completionPolicyJson` and learning records to mark course completion when criteria are met.

Completing `LessonProgress` only confirms content consumption per policy. It does not prove An has mastered a skill and does not create `SkillEvidence`.

## 5. Activities, Assignments, Attempts, and Responses

### 5.1 Catalog of 16 Tables

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `ActivityVersion` / `ACTIVITY_VERSION` | Concrete activity content: prompt, instructions, difficulty, estimated time, hash, publication | PK `id`; FK `activityId`; unique `(activityId, versionNo)`. |
| `Assignment` / `ASSIGNMENT` | Organizes an activity in a course; optionally linked to a lesson context | PK `id`; FKs to `Course`, `PracticeActivity`, creator `User`, and optional `Lesson`. |
| `AssignmentVersion` / `ASSIGNMENT_VERSION` | Pins activity version, optional rubric, mode, deadlines, attempt quota, and release policy | PK `id`; composite FKs to `Assignment` and `ActivityVersion` sharing the same activity; unique `(assignmentId, versionNo)`. |
| `Attempt` / `ATTEMPT` | One learner attempt with its own timer and status | PK `id`; FKs to `User` and `AssignmentVersion`; unique `(learnerId, assignmentId, attemptNo)`; optional FK to `RecommendationItem`. |
| `AttemptDraft` / `ATTEMPT_DRAFT` | Autosaved in-progress work | PK/FK `attemptId`; at most one draft per `Attempt`; `lockVersion` prevents concurrent overwrites. |
| `SubmissionRevision` / `SUBMISSION_REVISION` | Immutable submission snapshot: mode, content/hash, and submission time | PK `id`; FK `attemptId`, optional audio `FileAsset`; unique `(attemptId, revisionNo)`. |
| `RevisionParagraph` / `REVISION_PARAGRAPH` | Paragraph of a Writing submission for anchoring feedback | PK `id`; FK `revisionId`; unique `(revisionId, paragraphNo)`; stores text and offsets. |
| `Question` / `QUESTION` | Question bank identity and author | PK `id`; FK `authorId`; 1–N with `QuestionVersion`. |
| `QuestionVersion` / `QUESTION_VERSION` | Versioned question content: type, stimulus text, or optional audio | PK `id`; FKs to `Question` and optional `FileAsset`; unique `(questionId, versionNo)`. |
| `QuestionOption` / `QUESTION_OPTION` | Options for a question version | PK `id`; FK `questionVersionId`; unique code and position per question version. |
| `AssessmentItem` / `ASSESSMENT_ITEM` | Places a question version into an activity version with position and max marks | PK `id`; FKs to `ActivityVersion` and `QuestionVersion`; unique `(activityVersionId, position)`. |
| `AnswerKeyVersion` / `ANSWER_KEY_VERSION` | Versioned answer key for an activity version, with optional score conversion rules | PK `id`; FK `activityVersionId`; unique `(activityVersionId, versionNo)`. |
| `AnswerKeyEntry` / `ANSWER_KEY_ENTRY` | Correct answer and grading rules for one item in an answer key | PK `id`; FKs to `AnswerKeyVersion` and `AssessmentItem`; unique `(answerKeyVersionId, assessmentItemId)`. |
| `AnswerKeyOption` / `ANSWER_KEY_OPTION` | Set of correct options for a key entry | Composite PK `(entryId, optionId)`; joins `AnswerKeyEntry`–`QuestionOption`. |
| `ItemResponse` / `ITEM_RESPONSE` | Learner answer for one item in a submission revision | PK `id`; FKs to `SubmissionRevision` and `AssessmentItem`; unique `(revisionId, assessmentItemId)`. |
| `ResponseSelection` / `RESPONSE_SELECTION` | Set of options selected by the learner | Composite PK `(responseId, optionId)`; joins `ItemResponse`–`QuestionOption`. |

### 5.2 Separating Activity Content from Assignment Policy

For example, `READING_1` can be assigned as a 5-minute practice with 2 attempts, or as a 3-minute test with 1 attempt, without duplicating question content.

| Record | Illustrative Fields |
|---|---|
| `PracticeActivity` `READING_1` | `skillArea=READING`, `responseMode=OBJECTIVE` |
| `ActivityVersion` `AV_R1` | `activityId=READING_1`, `versionNo=1`, reading passage about a library |
| `Assignment` `ASG_R1` | `courseId=C1`, `activityId=READING_1`, `creatorId=MAI` |
| `AssignmentVersion` `ASGV_R1` | `assignmentId=ASG_R1`, `activityId=READING_1`, `activityVersionId=AV_R1`, `mode=PRACTICE`, `timeLimitSeconds=300`, `maxAttempts=2` |

Editing activity content creates a new `ActivityVersion`. Changing assignment policy creates a new `AssignmentVersion`. Started attempts retain their pinned version IDs; the service must not silently swap prompts or deadlines for an active attempt.

Attempt quotas are counted per `(learnerId, assignmentId)`, not per `assignmentVersionId`. Publishing a new assignment version does not reset a learner's attempt quota.

### 5.3 Start, Draft, Submit, and Retake Flow

1. API validates account, enrollment, access rights, publication status, open/close window, and remaining quota.
2. Allocate `attemptNo` and create `Attempt` pinned to the exact `AssignmentVersion` and `ActivityVersion`. If timed, compute `expiresAt` per policy.
3. Autosave updates `AttemptDraft`, using `lockVersion` to detect concurrent modifications.
4. On submit, the backend re-validates conditions and creates `SubmissionRevision` along with response data in a single transaction.
5. Writing saves `writingText` and `RevisionParagraph` rows; Speaking references `audioAssetId`; `OBJECTIVE` saves `ItemResponse`/`ResponseSelection`.
6. Editing a submitted response creates a new revision if `maxRevisions` permits. Retaking as a new opportunity creates a new `Attempt` and consumes quota.
7. Drafts do not generate assessment results or evidence. Revisions already used for grading must remain immutable per application rules.

### 5.4 Reading Example: From Question to Response

Passage: "The library opens at 9 a.m. on weekdays. Visitors must bring a student card."

| Table / Record | Data and Links |
|---|---|
| `Question` `Q1` → `QuestionVersion` `QV1` | "What time does the library open?", `SHORT_ANSWER` |
| `Question` `Q2` → `QuestionVersion` `QV2` | "What must visitors bring?", `SINGLE_CHOICE` |
| `QuestionOption` `A`/`B`/`C` | Reference `QV2`; `B` is "A student card" |
| `AssessmentItem` `ITEM1` | References `AV_R1` and `QV1`; position 1; `maxMarks=1` |
| `AssessmentItem` `ITEM2` | References `AV_R1` and `QV2`; position 2; `maxMarks=1` |
| `AnswerKeyVersion` `KEY_R1` | References `AV_R1` |
| `AnswerKeyEntry` `ENTRY1` | References `KEY_R1` and `ITEM1`; accepts `9 a.m.`, `9 am`, `9:00`, `9`; normalization rules in `gradingRuleJson` |
| `AnswerKeyEntry` `ENTRY2` | References `KEY_R1` and `ITEM2` |
| `AnswerKeyOption` | `entryId=ENTRY2`, `optionId=B` |
| `Attempt` `ATT_R1` | `learnerId=AN`, `assignmentId=ASG_R1`, `assignmentVersionId=ASGV_R1`, `activityVersionId=AV_R1` |
| `SubmissionRevision` `REV_R1` | `attemptId=ATT_R1`, `responseMode=OBJECTIVE` |
| `ItemResponse` `RESP1` | `revisionId=REV_R1`, `assessmentItemId=ITEM1`, `textAnswer="10 a.m."` |
| `ItemResponse` `RESP2` | `revisionId=REV_R1`, `assessmentItemId=ITEM2`, `textAnswer=null` |
| `ResponseSelection` | `responseId=RESP2`, `optionId=B` |

**`AnswerKeyOption` holds the correct option(s); `ResponseSelection` holds the learner's selected option(s).** They are not interchangeable. During grading, the backend matches both within the same activity version, question, and answer key, then writes `QuestionMark` and `AnswerKeyResult` (Section 6).

### 5.5 Listening and Supported Question Types

Listening reuses `QuestionVersion`, `AssessmentItem`, `AnswerKeyEntry`, and `ItemResponse`. Audio files can be referenced via `QuestionVersion.stimulusAssetId`; multiple questions may share one `FileAsset` per policy.

`QuestionType` currently supports three values: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, and `SHORT_ANSWER`. The schema has no dedicated models for UI-specific IELTS formats such as drag-and-drop, multi-cell tables, or matching. Supporting them requires mapping to existing items or extending the schema and grading rules.

For `MULTIPLE_CHOICE`, both `AnswerKeyOption` and `ResponseSelection` may contain multiple rows. Partial credit versus exact-set matching must be defined in `gradingRuleJson` and enforced by the backend.

## 6. Rubrics, AI, and Assessment Results

### 6.1 Catalog of 15 Tables

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `RubricVersion` / `RUBRIC_VERSION` | Versioned grading criteria set for a task type | PK `id`; unique `(rubricCode, versionNo)`; includes `taskType`, optional source reference, and `publishedAt`. |
| `RubricCriterion` / `RUBRIC_CRITERION` | Criterion within a rubric, with definition, weight, and max score | PK `id`; FK `rubricVersionId`; unique `(rubricVersionId, code)`. |
| `BandDescriptor` / `BAND_DESCRIPTOR` | Description of a band level for a criterion | PK `id`; FK `criterionId`; unique `(criterionId, bandValue)`. |
| `PromptVersion` / `PROMPT_VERSION` | Versioned AI instructions and expected output schema | PK `id`; unique `(promptCode, versionNo)`; referenced by grading configs and explanations. |
| `GradingConfig` / `GRADING_CONFIG` | Combination of rubric, prompt, provider, model, and settings | PK `id`; FKs to `RubricVersion` and `PromptVersion`. |
| `GradingRun` / `GRADING_RUN` | AI grading job for one revision with one config | PK `id`; FKs to `SubmissionRevision` and `GradingConfig`; unique `requestKey`; holds lease/token and status. |
| `ProviderAttempt` / `PROVIDER_ATTEMPT` | Log of each provider call, including response/error, tokens, and latency | PK `id`; FK `gradingRunId`; unique `(gradingRunId, attemptNo)`. |
| `AssessmentResult` / `ASSESSMENT_RESULT` | Shared result header: revision, source kind, optional rubric, overall score, scale, summary | PK `id`; FKs to `SubmissionRevision` and optional `RubricVersion`. |
| `AiResult` / `AI_RESULT` | Provenance and quality check status of an AI assessment | PK shared with `AssessmentResult`; composite FK ensuring matching revision; unique `gradingRunId`. |
| `TeacherResult` / `TEACHER_RESULT` | Provenance of an instructor-decided result | PK shared with `AssessmentResult`; composite FK ensuring matching revision; unique `decisionId`. |
| `AnswerKeyResult` / `ANSWER_KEY_RESULT` | Objective grading result holding `rawScore` and `maxScore` | PK shared with `AssessmentResult`; FK `answerKeyVersionId`; owns `QuestionMark` rows. |
| `CriterionScore` / `CRITERION_SCORE` | Score and explanation per criterion for a result | PK `id`; composite FKs enforcing result and criterion share `rubricVersion`; unique `(resultId, criterionId)`. |
| `QuestionMark` / `QUESTION_MARK` | Per-question score comparing a response against a key entry | PK `id`; FKs to `AnswerKeyResult`, `ItemResponse`, `AnswerKeyEntry`; unique `(answerKeyResultId, responseId)`. |
| `Finding` / `FINDING` | Specific feedback point, strength, or issue in a result | PK `id`; FK `resultId`; optionally linked to `CriterionScore` and `Skill`. |
| `FindingAnchor` / `FINDING_ANCHOR` | Quoted text span and position grounding a finding | PK `id`; FK to `Finding` and `RevisionParagraph`; stores `exactQuote` and offsets. |

### 6.2 Rubrics and Versioning

A rubric defines criteria and band descriptors for a task type. For example, Writing Task 2 uses criteria `TR`, `CC`, `LR`, and `GRA`, each with `BandDescriptor` rows.

`rubricCode` identifies the criteria set; `versionNo` tracks its revisions. Different topics within Writing Task 2 do not automatically require different rubrics, nor does updating a grading prompt require changing the rubric.

**Example:** `AssignmentVersion` pins `RUBRIC_W1`; `GradingConfig` uses `RUBRIC_W1` and `PROMPT_W3`; `GradingRun` records that config; `AssessmentResult` and `CriterionScore` reference the same rubric. Prompts can be iterated without altering grading standards.

Versioning provides traceability, not deterministic provider outputs on replay. Sample descriptors are illustrative and do not represent a complete official rubric.

### 6.3 Shared Result Header and Three Source Subtypes

```text
AssessmentResult RESULT_X
  └─ exactly one subtype matching kind:
       AiResult         if AI
       TeacherResult    if TEACHER
       AnswerKeyResult  if ANSWER_KEY
```

The subtype ID equals the `AssessmentResult` ID; it is not a second independent result. One revision may have multiple `AssessmentResult` rows: initial AI, instructor review, appeal re-grade, or re-run with a different config.

By design, `AI` and `TEACHER` use an appropriate rubric; `ANSWER_KEY` does not require a rubric and references `AnswerKeyVersion`. `ScoreScale` distinguishes `BAND` from `RAW`. Do not treat a two-question Reading `overallScore` as an IELTS band simply because it is numeric.

### 6.4 Answer-Key Grading Flow

1. Select a valid `AnswerKeyVersion` for the `ActivityVersion` per grading policy.
2. Read `ItemResponse` and `ResponseSelection` in the revision; join to `AssessmentItem` and `AnswerKeyEntry`.
3. Normalize answers per `gradingRuleJson`: trim, case sensitivity, whitespace, word limits, and accepted variants.
4. Score each item in the backend; create `AssessmentResult` (`ANSWER_KEY`), `AnswerKeyResult`, and `QuestionMark` in one transaction.
5. Verify the sum of `awardedMarks` equals `rawScore`, with `0 <= rawScore <= maxScore`.
6. Create `SkillObservation` rows using `ItemSkill` and aggregation rules, then accept/publish via `AcceptedAssessment` if eligible.

**Reading example result (from Section 5):** `RESP1` scores 0, `RESP2` scores 1. `AssessmentResult` `RESULT_R1` has `scoreScale=RAW`, `overallScore=1`; `AnswerKeyResult` (same ID) has `rawScore=1`, `maxScore=2`, `answerKeyVersionId=KEY_R1`. Two `QuestionMark` rows record item-level scoring.

`AssignmentVersion` has no direct FK to `AnswerKeyVersion`. The service must define key selection at grading time; `AnswerKeyResult` pins the exact key used for auditability. Editing a key must not retroactively alter saved results.

### 6.5 AI Grading Flow

1. Pin an immutable `SubmissionRevision` with its activity, rubric, prompt, and `GradingConfig`.
2. Create `GradingRun` (`QUEUED`) and an `OutboxEvent` in the same transaction as the submission per pipeline design.
3. A worker claims the job using status, lease, and token checks rather than relying solely on Redis message presence.
4. Each provider call creates a `ProviderAttempt`. Transient network errors may retry; refusals, incomplete outputs, and invalid outputs are logged distinctly.
5. Validate output: structure, all required criteria, score bounds, task match, allowed skills, and exact quotes from the submission.
6. Persist valid output as `AssessmentResult` (`AI`), `AiResult`, `CriterionScore`, `Finding`/`FindingAnchor`, and `SkillObservation`.
7. `AiResult` records `qualityStatus` and `validationJson`; flagged outputs require review handling. Errors or refusals must never be converted into fabricated scores.
8. AI scores may be shown as provisional if the release policy allows; they do not automatically become official skill evidence.

**Example:** `RUN_W1` grades `REV_W1` with `CONFIG_W1`; `ProviderAttempt` 1 is `ERROR`, attempt 2 is `SUCCESS`. This represents one grading job with two provider calls; `RESULT_AI` with overall `6.0` is illustrative.

### 6.6 Findings and In-Submission Anchors

A `Finding` can link to a `CriterionScore` to justify a score and to a `Skill` to tag the relevant competency. A `Finding` may have multiple `FindingAnchor` rows or none if it is a holistic comment permitted by policy.

`RevisionParagraph` stores paragraphs and their positions within the revision text. `FindingAnchor` uses paragraph-relative `[startOffset, endOffset)` ranges plus `exactQuote`. Character indexing conventions must be consistent at implementation time—never mix UTF-8 byte offsets with application character indices. Sample data uses paragraph-relative offsets.

The backend must verify that the paragraph belongs to the same revision as the result, offsets fall within bounds, and `exactQuote` matches verbatim. RAG is not needed to locate sentences inside the learner's own submission.

## 7. Instructor Review, Publication, and Appeals

### 7.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `ReviewCase` / `REVIEW_CASE` | Instructor review task, assignee, priority, and status | PK `id`; FK `revisionId`; optional `targetRunId` must belong to the same revision; `assigneeId` to `User`. |
| `ReviewDecision` / `REVIEW_DECISION` | Instructor decision, rationale, and replacement chain | PK `id`; composite FK to `ReviewCase` sharing revision; FK `teacherId`; self-FK `supersedesId`; unique `(reviewCaseId, decisionNo)`. |
| `AcceptedAssessment` / `ACCEPTED_ASSESSMENT` | Accepted official result, release schedule, and current flag | PK `id`; unique `resultId`; composite FK enforcing `resultKind`/`revisionId` match; `supersedesId` points to replaced accepted record. |
| `Appeal` / `APPEAL` | Learner request to review an accepted assessment | PK `id`; composite FK to `AcceptedAssessment` sharing revision; `requesterId` to `User`; optional `reviewCaseId` for tracking. |

### 7.2 Instructor Review Flow

1. Create `ReviewCase` for a submission, linking `targetRunId` if reviewing an AI run. Manual grading does not require a `GradingRun`.
2. An authorized instructor claims the case. Use `lockVersion` and status checks to prevent concurrent conflicting decisions.
3. The instructor inspects the submission, rubric, provisional AI score, and findings (if permitted).
4. Create `ReviewDecision`, `AssessmentResult` (`TEACHER`), `TeacherResult`, `CriterionScore`, and observations/findings in one transaction.
5. Per policy, create `AcceptedAssessment` and publish immediately or schedule via `releaseAfter`.

`TeacherResult` is not required to copy `AiResult`. It is an independent evaluation with an accountable instructor and rationale.

### 7.3 Acceptance, Publication, and Current State

- `acceptedAt`: when the result was accepted.
- `releaseAfter`: earliest scheduled publication timestamp, if any.
- `publishedAt`: actual publication timestamp; `null` means unpublished.
- `isCurrent`: marks the active official source for the revision.
- `supersedesId`: references the previously accepted record replaced by this one.

Business rules permit only `TEACHER` and `ANSWER_KEY` results in `AcceptedAssessment`. AI results remain stored independently and may be displayed provisionally. `AiResult.qualityStatus=PASSED` does not substitute for acceptance.

An accepted result awaiting publication is not yet the active official source. When replacing a source, lock the revision context, clear `isCurrent` on the old record, set `isCurrent=true` on the newly published record, and emit an event in the same transaction.

Uniqueness of `isCurrent` is scoped per **revision**. When building profiles, the service must also select across revisions of the same `Attempt`; current accepted records on different revisions of one attempt are not independent attempts.

### 7.4 Writing and Appeal Example

| Step | Key Records | Outcome |
|---|---|---|
| AI grading | `RESULT_AI` + `AiResult` | Provisional score 6.0 |
| Mai's initial review | `CASE_W1` → `DECISION_OLD` → `RESULT_TEACHER_OLD` + `TeacherResult` | Instructor score 5.5 |
| Initial publication | `ACCEPT_OLD` → `RESULT_TEACHER_OLD` | `publishedAt` set, `isCurrent=true` |
| An submits appeal | `APPEAL_W1` → `ACCEPT_OLD` and `REV_W1` | Creates `CASE_APPEAL` for re-review |
| Mai re-evaluates | `DECISION_NEW` supersedes `DECISION_OLD`; creates `RESULT_TEACHER_NEW` | Updated score 6.0 |
| Replacement publication | `ACCEPT_NEW` → `RESULT_TEACHER_NEW`, `supersedesId=ACCEPT_OLD` | Old `isCurrent=false`; new `isCurrent=true` |
| Profile update | `OutboxEvent` → worker re-selects evidence → new profile | Historical profiles and recommendations remain intact |

Old scores, decisions, appeals, and profiles are preserved for auditability. `supersedesId` must stay within valid context with no self-references or cycles; self-referential FKs alone do not enforce these constraints.

## 8. Skills and Evidence

### 8.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `Skill` / `SKILL` | Granular skill catalog with observable definitions | PK `id`; unique `code`; `skillArea` specifies Reading/Listening/Writing/Speaking. |
| `SkillPrerequisite` / `SKILL_PREREQUISITE` | Prerequisite skills and optional strength/support thresholds | Composite PK `(skillId, prerequisiteSkillId)`; both FKs to `Skill`. |
| `LearningItemSkill` / `LEARNING_ITEM_SKILL` | Maps content to targeted skills, purpose, and coverage | Composite PK `(learningItemId, skillId)`; joins `LearningItem`–`Skill`. |
| `ItemSkill` / `ITEM_SKILL` | Maps assessment items to observable skills and weights | Composite PK `(assessmentItemId, skillId)`; joins `AssessmentItem`–`Skill`. |
| `SkillObservation` / `SKILL_OBSERVATION` | Skill outcome and rationale within a result | PK `id`; FKs to `AssessmentResult` and `Skill`; unique `(resultId, skillId)`. |
| `SkillEvidence` / `SKILL_EVIDENCE` | Observation linked to an accepted source for profile calculation | PK `id`; composite FKs to `AcceptedAssessment` and `SkillObservation` sharing `resultId`; unique `(acceptedId, observationId)`. |

### 8.2 Tagging Content and Questions with Skills

For example, `Skill` `W_SUPPORT` is "Develop arguments with examples." `LearningItemSkill` links instructional lessons and Writing practice activities to it. `SkillPrerequisite` may require an argument-formulation skill beforehand.

In Reading, `ItemSkill` links `ITEM1` and `ITEM2` to "Locate explicit details." Item scores serve as inputs; the service aggregates them per policy into one `SkillObservation` per `(resultId, skillId)` pair, which is unique.

The prerequisite graph must be acyclic. A single lesson can target multiple skills, and a skill can be supported by multiple lessons or activities.

### 8.3 Observations vs. Eligible Evidence

| Case | Can Store `SkillObservation`? | Eligible as Official Profile Evidence? |
|---|---|---|
| AI observes a skill | Yes | No, under current source policy |
| Instructor graded, unpublished | Yes | Not yet eligible |
| Instructor published valid source | Yes | Yes, after eligibility checks |
| Answer-key result accepted and published | Yes | Yes, per skill mapping and policy |
| Observation from superseded source | Retained | Preserved for history; not re-counted as current |

`SkillObservation` outcomes are `MET`, `PARTIAL`, `NOT_MET`, and `NOT_OBSERVED`. `NOT_OBSERVED` means insufficient signal, not failure. The absence of error findings alone does not establish `MET`.

`SkillEvidence` stores `evidencePolicyVersion` as a string and **has no direct FK to `PolicyVersion`**. Services need a mapping convention or an added relation if stricter traceability is required. The two composite FKs ensure observation and accepted records share `resultId`; they do not check publication state or learner identity.

### 8.4 An's Writing Example

| Observation | Source Result | `W_SUPPORT` | Evidence Record |
|---|---|---|---|
| `OBS_AI_SUPPORT` | `RESULT_AI` | `PARTIAL` | Excluded from official profile |
| `OBS_OLD_SUPPORT` | `RESULT_TEACHER_OLD` | `NOT_MET` | `EVID_OLD` linked to `ACCEPT_OLD` |
| `OBS_NEW_SUPPORT` | `RESULT_TEACHER_NEW` | `PARTIAL` | `EVID_NEW` linked to `ACCEPT_NEW` |

Before the appeal, the profile uses `EVID_OLD`. After the appeal, the new profile selects `EVID_NEW` without double-counting both as two attempts. AI score `6.0` and its observation remain stored but do not become official evidence.

### 8.5 Three Distinct Meanings of "Evidence"

| Record | Business Question |
|---|---|
| `FindingAnchor` | Which span in the learner's submission supports this feedback? |
| `SkillEvidence` | Which skill observation comes from an eligible source for profile calculation? |
| `ExplanationCitation` | Which knowledge base chunk supports this explanation? |

These concepts are related but non-interchangeable. A RAG citation from a reference document is not a new learner submission.

## 9. Learner Competency Profile

### 9.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `PolicyVersion` / `POLICY_VERSION` | Versioned rules, config, and `codeVersion` for business algorithms | PK `id`; unique `(policyCode, versionNo)`; `policyKind` distinguishes purpose. |
| `LearnerProfileVersion` / `LEARNER_PROFILE_VERSION` | Snapshot of a learner's profile, goals, and input evidence watermark | PK `id`; FKs `learnerId` and `projectionPolicyId`; unique `(learnerId, versionNo)`. |
| `LearnerSkillState` / `LEARNER_SKILL_STATE` | State of one skill within a profile version | Composite PK `(profileId, skillId)`; stores `strength`, `support`, `evidenceCount`, and `observationStatus`. |
| `ProfileContribution` / `PROFILE_CONTRIBUTION` | Exact list of evidence contributing to a profile, with weights | Composite PK `(profileId, evidenceId)`; joins `LearnerProfileVersion`–`SkillEvidence`. |

### 9.2 Profile Projection Flow

1. Worker receives an event for a published/superseded source or a policy-relevant goal change.
2. Query eligible `AcceptedAssessment` records for the learner, verifying publication and active status at projection time.
3. For each `(Attempt, Skill)`, select one eligible source per policy (e.g., the highest eligible revision). Never count multiple revisions or sources for the same attempt.
4. Exclude observations ineligible for `strength` calculation per policy; retain `UNKNOWN` when no valid observations exist rather than defaulting to `0`.
5. Apply `projectionPolicyId` to compute skill states.
6. Create `LearnerProfileVersion`, `LearnerSkillState`, and `ProfileContribution` in one transaction.
7. Store `goalSnapshotJson` and `evidenceWatermark` to explain inputs. The watermark does not replace `ProfileContribution`.

Never overwrite old profiles when scores change. Keep historical profiles to explain past recommendations; create a new profile version for current state.

### 9.3 Metric Semantics

- **`strength`:** performance level computed by an internal configured formula; nullable when valid observations are insufficient. Not an IELTS band.
- **`support`:** data sufficiency score per system rules, not a statistical probability or confidence interval.
- **`evidenceCount`:** count of evidence records included after source selection/filtering.
- **`observationStatus`:** `UNKNOWN` (no valid observations), `INSUFFICIENT` (too little data), or `OBSERVED` (meets policy threshold). `OBSERVED` does not mean mastered.

**Sample example:** In `PROFILE_AN_V2`, `W_SUPPORT` has `strength=0.5`, `support≈0.3333`, `evidenceCount=1`, and `INSUFFICIENT`. An unobserved Reading inference skill has `strength=null`, `evidenceCount=0`, and `UNKNOWN`. These are demo metrics—never interpret `0.5` as Band 5.0 or a 50% mastery probability.

## 10. Learning Recommendations

### 10.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `RecommendationRun` / `RECOMMENDATION_RUN` | One recommendation generation run tied to a profile and policy, storing context and candidates | PK `id`; composite FK `(profileId, learnerId)` ensures profile ownership; FK `policyId`. |
| `RecommendationItem` / `RECOMMENDATION_ITEM` | Recommended item with rank, total score, components, rationale, and target versions | PK `id`; FKs `runId` and `learningItemId`; composite FKs to activity/assignment versions for practice; unique rank and item per run. |

### 10.2 Selection Flow

1. Select the appropriate profile version and recommendation policy.
2. Identify needs: unobserved skills, skills needing practice, or prerequisite gaps.
3. Find candidate content via `LearningItemSkill`, checking `SkillPrerequisite` and `LearnerSkillState`.
4. Filter by access rights, enrollment, publication status, assignment schedule, quota, prerequisites, and recency rules.
5. Rank candidates and persist `contextSnapshotJson` and `candidateSnapshotJson` on `RecommendationRun`.
6. Create `RecommendationItem` rows with `totalScore`, `scoreComponentsJson`, `reasonCode`, `reasonText`, and `targetSnapshotJson`.
7. For lessons, target version FKs are `null`. For practice, pin both `targetActivityVersionId` and `targetAssignmentVersionId` matching `learningItemId`.
8. When the learner opens a recommendation, re-verify permissions and eligibility at execution time; old snapshots do not grant permanent access.

Additional SQL constraints currently cap `rank` between `1` and `3`; this is a design limit on output items, not on evaluated candidates. Policy and UI must stay aligned if this limit changes.

### 10.3 Example and Feedback Loop

`PROFILE_AN_V2` shows `W_SUPPORT` has only one evidence record, insufficient for a stable conclusion. Sample recommendations:

| Rank | LearningItem | Reason |
|---|---|---|
| 1 | `WRITING_2` — new prompt on public transport | Needs another opportunity to observe argument support |
| 2 | `LESSON_SUPPORT` — guide on using examples | Reinforces linking examples to main claims |

An starts `WRITING_2`, creating a new `Attempt` with `recommendationItemId` pointing to rank 1 and matching pinned versions. The service must verify the recommendation belongs to An; version FKs alone do not enforce learner ownership.

After submission, grading, and source acceptance, new evidence flows into a new profile and subsequent recommendation run. Opening a recommendation or saving a draft does not prove recommendation effectiveness.

The schema tracks practice starts from recommendations via `Attempt`. It has no dedicated table for impressions, clicks, ratings, or lesson-open attribution; tracking those requires additional instrumentation.

## 11. Discussions, Notifications, Moderation, and Events

### 11.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `DiscussionThread` / `DISCUSSION_THREAD` | Course discussion thread, optionally tied to a learning item | PK `id`; FKs `courseId`, `creatorId`, and optional `contextItemId`. |
| `DiscussionPost` / `DISCUSSION_POST` | Post content, author, status, and nested replies | PK `id`; FKs `threadId`, `authorId`; optional self-FK `parentPostId`. |
| `Notification` / `NOTIFICATION` | In-app user notification with read status | PK `id`; FK `recipientId`; `navigationPath` and `contextSnapshotJson` describe target/context. |
| `ModerationReport` / `MODERATION_REPORT` | Report against a course, learning item, or post, with resolution | PK `id`; FKs `reporterId`, `resolverId`, and exactly one target (`Course`, `LearningItem`, or `DiscussionPost`). |
| `OutboxEvent` / `OUTBOX_EVENT` | Background dispatch event with delivery status and retry count | PK `id`; `eventType`, `aggregateType`/`Id`/`Version`, and `payloadJson`; `aggregateId` is not a DB-enforced polymorphic FK. |
| `AuditEvent` / `AUDIT_EVENT` | Audit log of actor, action, target, and before/after state | PK `id`; optional `actorId` to `User`; `entityType`/`entityKey` identify targets by convention, not FKs. |

### 11.2 Discussion and Moderation Example

An creates a thread in `C1` with `contextItemId` pointing to a Writing activity. Mai replies with a `DiscussionPost`; any `parentPostId` must belong to the same thread. A post by Binh is reported: `ModerationReport` references `postId` and `reporterId`; an admin resolves it, updates post status, and records rationale/outcome.

Each report targets exactly one entity by design. Hiding a post does not require deleting the thread or historical replies. Visibility of hidden content is enforced by the service.

### 11.3 Distinct Roles of Outbox, Notifications, and Audit

Publishing a Writing result:

1. Transaction commits the current `AcceptedAssessment` and an `OutboxEvent` with an application-defined `eventType`.
2. Dispatcher reads the event and enqueues a job using a stable ID.
3. Worker processes evidence/profile updates or creates a `Notification` per its responsibility.
4. `AuditEvent` records who published the result and which entity changed.

The outbox ensures background work is persisted atomically with domain changes. It does not guarantee exactly-once execution; workers must be idempotent against duplicate deliveries or mid-flight crashes. `DISPATCHED` only confirms handoff by the dispatcher, not completion of downstream tasks.

`Notification` is user-facing data; `AuditEvent` is for compliance/traceability; `OutboxEvent` is for asynchronous orchestration. Never conflate these three tables.

## 12. RAG and Cited Explanations

### 12.1 Table Catalog

| Prisma Model / PostgreSQL Table | Business Responsibility | Key Identifiers & Relationships |
|---|---|---|
| `KnowledgeDocument` / `KNOWLEDGE_DOCUMENT` | Course knowledge document, owner, status, and visibility scope | PK `id`; FKs `courseId`, `ownerId`, and optional `sourceItemId`. |
| `KnowledgeDocumentVersion` / `KNOWLEDGE_DOCUMENT_VERSION` | Versioned document content, hash, and optional source file | PK `id`; FKs `documentId` and optional `fileAssetId`; unique `(documentId, versionNo)`. |
| `KnowledgeChunk` / `KNOWLEDGE_CHUNK` | Chunk split from a document version, text, and optional embedding | PK `id`; FK `documentVersionId`; unique `(documentVersionId, chunkNo)`; stores embedding model/config. |
| `FeedbackExplanation` / `FEEDBACK_EXPLANATION` | Learner Q&A explanation turn, optionally scoped to a revision/finding | PK `id`; FKs `learnerId`, `promptVersionId`, and optional `revisionId`/`findingId`; stores provider/model and `retrievalSnapshotJson`. |
| `ExplanationCitation` / `EXPLANATION_CITATION` | Citation in an explanation pinning the source chunk | Composite PK `(explanationId, citationNo)`; FKs `explanationId` and `chunkId`; stores `exactQuote`. |

### 12.2 Data Flow

1. Instructor creates a `KnowledgeDocument` for approved reference material.
2. Create a `KnowledgeDocumentVersion` holding immutable `textSnapshot` and optional source file.
3. Split content into `KnowledgeChunk` rows and generate embeddings with the configured model.
4. An asks about a `Finding`; the backend verifies permissions and filters accessible documents before retrieval.
5. Select relevant chunks, inject them into the explanation prompt, and save `FeedbackExplanation` with `retrievalSnapshotJson`.
6. Save `ExplanationCitation` rows pointing to the exact chunk, document version, and quote for learner verification.

**Example:** A `Finding` states, "Example provided, but the link to the main claim is unclear." The explanation cites a chunk from `LESSON_SUPPORT` on writing linking sentences. `ExplanationCitation` proves the explanation's source; `FindingAnchor` locates the sentence in An's essay; `SkillEvidence` governs profile updates.

RAG is not required for answer-key grading or instructor sign-off. `FeedbackExplanation` must never alter scores, publish results, or generate evidence. All score changes must go through Assessment/Review flows.

`KnowledgeChunk.embedding` uses PostgreSQL's `vector` type. The server must have `pgvector` installed and enabled before running the migration. Vector dimensions, embedding model, chunking strategy, and indexes must be finalized at implementation time; the schema does not define a complete retrieval configuration.

## 13. States and Transaction Boundaries

### 13.1 Core State Enums and Fields

These values exist in the schema; state transitions are business rules enforced by services, not automated database workflows.

| Entity | State Values / Field | Meaning |
|---|---|---|
| `User` | `ACTIVE`, `SUSPENDED`, `CLOSED` | Active, suspended, or closed account |
| `InstructorApplication` | `PENDING`, `APPROVED`, `REJECTED` | Pending review and decision outcomes |
| Publishable content | `DRAFT`, `PUBLISHED`, `HIDDEN`, `ARCHIVED` | Authoring, live, hidden, or archived; versions have separate `publishedAt` timestamps |
| `Attempt` | `IN_PROGRESS`, `SUBMITTED`, `FINISHED`, `CANCELLED` | Active, submitted, completed, or cancelled; `FINISHED` does not indicate score publication |
| `GradingRun` | `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED` | AI job lifecycle; retries require explicit lease/token rules |
| `ProviderAttempt` | `SUCCESS`, `REFUSED`, `INCOMPLETE`, `INVALID`, `ERROR` | Outcome of an individual provider call |
| `AiResult` | `PASSED`, `FLAGGED` | System validation/quality status, not acceptance status |
| `ReviewCase` | `PENDING`, `CLAIMED`, `CONFIRMED`, `CANCELLED` | Awaiting pickup, claimed, decided, or cancelled |
| `Appeal` | `PENDING`, `IN_REVIEW`, `RESOLVED`, `REJECTED` | Submitted, under review, resolved, or rejected |
| `SkillObservation` | `MET`, `PARTIAL`, `NOT_MET`, `NOT_OBSERVED` | Skill outcome on one result, not a job status |
| `LearnerSkillState` | `UNKNOWN`, `INSUFFICIENT`, `OBSERVED` | Data sufficiency level in a profile |
| `ModerationReport` | `PENDING`, `RESOLVED`, `DISMISSED` | Open, actioned, or dismissed report |
| `OutboxEvent` | `PENDING`, `DISPATCHED`, `FAILED` | Dispatcher delivery state |

`Enrollment.status`, `LessonProgress.status`, `DiscussionThread.status`, and `DiscussionPost.status` are currently `String` fields, not enums. Services must enforce canonical value sets and transition rules rather than accepting arbitrary strings.

### 13.2 Atomic Write Groups

| Action | Records Written in the Same Transaction |
|---|---|
| Create content | `LearningItem` and matching `Lesson` or `PracticeActivity`, plus required child records |
| Approve instructor | `InstructorApplication` decision and corresponding role grant per policy |
| Start attempt | Quota/`attemptNo` check and `Attempt` creation under appropriate concurrency control |
| Submit attempt | `SubmissionRevision`, paragraphs or responses/selections, `Attempt` update; `GradingRun`/outbox if AI-graded |
| Save answer-key grade | `AssessmentResult`, `AnswerKeyResult`, `QuestionMark`, and related result rows |
| Save AI output | `AssessmentResult`, `AiResult`, `CriterionScore`, and validated findings/observations |
| Instructor decision | `ReviewDecision`, `AssessmentResult`, `TeacherResult`, and detail rows |
| Publish / replace source | Clear old `isCurrent`, insert/update new `AcceptedAssessment`, `publishedAt`, and `OutboxEvent` |
| Build profile | `LearnerProfileVersion`, `ProfileContribution`, and `LearnerSkillState` |
| Generate recommendations | `RecommendationRun` and `RecommendationItem` rows |

Never hold a database transaction open while waiting for an AI provider response. Separate job claiming, network calls, and result persistence; verify the worker still holds a valid lease/token before writing results.

## 14. Integrity Rules and Current Limitations

### 14.1 Enforcement Layers

| Layer | What It Enforces | What It Does Not Enforce |
|---|---|---|
| Prisma schema & migrations | Types, nullability, PKs, uniques, single/composite FKs | Permissions, cross-table business context, publication workflows, score quality |
| Domain constraints migration | 17 CHECK constraints, 3 partial unique indexes, and triggers for two parent–subtype pairs | AI accuracy, quote validity, evidence selection, profile math, user authorization |
| Services, workers & transactions | Business rules, authZ, concurrency, idempotency, algorithms | Must be implemented in code; docs or schema comments do not enforce rules at runtime |

The repository includes the [domain constraints migration](../../backend/prisma/migrations/20261025000000_enforce_domain_constraints/migration.sql) containing the CHECK constraints, partial unique indexes, and triggers above. Apply via `npx prisma migrate deploy` from `backend/`; do not run SQL manually. This document does not inspect any live database catalog and makes no claim about whether migrations have been applied to a specific environment. Prior schema migrations dropped legacy tables; back up and plan data migration if retaining existing data.

### 14.2 Critical Business Invariants

1. **Course alignment:** lessons, activities, assignments, enrollments, progress, and discussion contexts must belong to the appropriate course. Existing FKs do not replace authorization checks.
2. **Version pinning:** attempts retain their pinned activity and assignment versions; grading configs and rubrics must align with the assignment.
3. **Item alignment:** responses belong to items in the attempted activity version; options belong to that question; key entries, results, and responses share context.
4. **Mode-specific payloads:** Writing has text, Speaking has audio, `OBJECTIVE` has item responses; do not mix payload types.
5. **Valid sources:** only `TEACHER` and `ANSWER_KEY` may be accepted; each `AssessmentResult` and `LearningItem` has exactly one matching subtype.
6. **Release timing:** accepted does not mean published; learners see provisional or official results strictly per release policy.
7. **Valid evidence:** sources must be published, match the learner, meet eligibility rules, and never double-count the same `(Attempt, Skill)` in a profile.
8. **Missing data vs. weakness:** `UNKNOWN`/`NOT_OBSERVED` must not be coerced to `0`; distinguish insufficient signal from low competency.
9. **Recommendation targets:** practice recommendations pin both versions; lessons have no practice targets; re-validate learner and eligibility when starting.
10. **Immutable history:** used submissions, results, and versions are not overwritten; corrections create new versions with replacement links.
11. **Idempotent jobs:** combine `requestKey`, unique constraints, transactions, and duplicate-event handling; queues alone do not guarantee idempotency.
12. **Acyclic graphs:** skill prerequisites, nested replies, and `supersedesId` chains must be validated for context and cycle-freedom.

### 14.3 Intentional Advanced Constraints

- Composite `(id, kind, revisionId)` keys are used as FK targets even though `id` is unique, ensuring subtypes match the parent's source kind and revision.
- `SkillEvidence` uses two composite FKs sharing `resultId` so an observation from result A cannot pair with an acceptance of result B.
- `CriterionScore` references `rubricVersion` from both the result and the criterion, preventing cross-rubric scoring.
- Conditional unique indexes on `isCurrent` allow multiple historical `false` rows. Never replace them with `UNIQUE (revisionId, isCurrent)`, which would allow only one historical `false` row.
- `onDelete`/`onUpdate Restrict` protects referenced records from deletion/key-mutation, but does not prevent all `UPDATE` or `DELETE` statements on historical rows. Immutability requires service logic or database privileges.

### 14.4 Data Types and Structured Fields

- UUIDs are used for business entities. Join tables use composite PKs when no surrogate ID is needed.
- `Decimal` stores scores and weights; `strength`/`support` bounds must be enforced by policy—`Decimal` alone does not restrict values to `0–1`.
- `Timestamptz` stores instants; UI formats per user timezone. `targetExamDate` is a calendar date and must be handled differently from an instant.
- JSON columns store configs, snapshots, draft payloads, and provider outputs. Each JSON shape needs an explicit validator; JSON keys are not FKs.
- Hashes aid content/input deduplication and identification; they do not prove grading quality or access rights.
- Raw provider responses, submission text, session tokens, and audit logs contain sensitive data: enforce read access control and retention policies; never expose raw provider logs to the frontend.

## 15. Common Business Query Paths

These paths show logical data traversal; not every hop is a single direct FK.

| Query Need | Traversal Path |
|---|---|
| Which courses is An enrolled in? | `User` → `Enrollment` → `Course` |
| Who can teach course `C1`? | `Course` → `CourseInstructor` → `User` (plus `UserRole` and status checks) |
| An's content and progress in a course? | `Course` → `Chapter`/`LearningItem` → `Lesson`; `Enrollment` → `LessonProgress` |
| Exact prompt/questions An attempted? | `Attempt` → `AssignmentVersion` → `ActivityVersion`; `ActivityVersion` → `AssessmentItem` → `QuestionVersion` |
| What did An submit? | `Attempt` → `SubmissionRevision` → `ItemResponse` → `ResponseSelection`/`QuestionOption`; Writing reads `writingText`; Speaking reads `audioAssetId` |
| Why did Reading score 1/2? | `AssessmentResult` → `AnswerKeyResult` → `QuestionMark` → `ItemResponse` and `AnswerKeyEntry` → `AnswerKeyVersion` |
| Which config did AI use? | `AiResult` → `GradingRun` → `GradingConfig` → `PromptVersion`/`RubricVersion`; `GradingRun` → `ProviderAttempt` |
| Who decided the instructor score? | `TeacherResult` → `ReviewDecision` → `User`; `ReviewDecision` → `ReviewCase` → `SubmissionRevision` |
| Which official result is active? | `SubmissionRevision` → published/current `AcceptedAssessment` → `AssessmentResult` (subject to release policy) |
| Why did a score change? | `AcceptedAssessment.supersedes`; `ReviewDecision.supersedes`; `Appeal` → `ReviewCase` and related decisions |
| Where is feedback anchored in the essay? | `AssessmentResult` → `Finding` → `FindingAnchor` → `RevisionParagraph` |
| Why does the profile rate a skill this way? | `LearnerSkillState` → `LearnerProfileVersion` → `ProfileContribution` → `SkillEvidence` → `SkillObservation`/`AcceptedAssessment` → `AssessmentResult` → `SubmissionRevision` → `Attempt` |
| Why was this item recommended? | `RecommendationItem` → `RecommendationRun` → `LearnerProfileVersion`/`PolicyVersion` (inspect context, candidates, `scoreComponents`, and reason) |
| Did the learner start from a recommendation? | `Attempt.recommendationItemId` → `RecommendationItem` → `RecommendationRun` (verify learner and target versions) |
| Which document supports an explanation? | `FeedbackExplanation` → `ExplanationCitation` → `KnowledgeChunk` → `KnowledgeDocumentVersion` → `KnowledgeDocument` |
| Who modified or published a record? | `AuditEvent` by `actorId` and `entityType`/`entityKey`, cross-referenced with domain timestamps |

## 16. Seed Scope and Sample Scenarios

### 16.1 Current Executable Seed

`seed.ts` uses `upsert` to initialize author-side data: 3 roles, 4 accounts, a Reading course with a lesson, 2-question practice, options, and answer key; a Writing Clinic course with 6 skills and 6 activities; instructor assignments, enrollments, versioned assignments, and a demo Writing rubric. Re-running the seed preserves matching records and does not reset existing account passwords.

The seed does not create `Attempt`, `SubmissionRevision`, AI/instructor/answer-key results, evidence, profiles, or recommendations. Running the seed does not execute those workflows or import `full-system-sample-data.json`.

### 16.2 System-Wide Sample Scenarios

Sample scenarios referenced throughout this document cover content, Writing (AI, instructor review, appeal), Reading, Listening, Speaking, profiles, recommendations, discussions/moderation, outbox/audit, and RAG. These are illustrative examples for reading relationships—not real evaluation outputs or claims that those records exist in the database.

At the reference date, `full-system-sample-data.json` from earlier discussions is not present in the workspace. This document neither recreates nor imports that file. References to "sample" denote illustrative scenarios that stand independently of any JSON file.

If a full seed dataset is built later, it must handle `Decimal`/`BigInt` types, timestamps, and Prisma `null` conventions rather than treating example JSON as a raw `createMany` payload. Media files must be uploaded to test audio/PDF flows, and embeddings must be generated to test retrieval. Any loader must respect FK order, parent/subtype invariants, and transactions, while keeping demo data isolated from production environments.

This document describes the database design and rules to be implemented. No migrations, seeds, or database modifications were executed while authoring it.
