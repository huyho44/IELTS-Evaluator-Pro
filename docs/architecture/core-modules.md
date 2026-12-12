# Core Backend Modules: Integration Notes

Integration notes for `auth`, `courses`, `submissions`, `grading`, `reviews`, and `recommendations` on the current UUID Prisma schema. See the [MVP guide](../guides/mvp.md) for UI workflows and operations.

## Runtime Prerequisites

- Apply existing migrations (`init`, `newdatabase`, [domain constraints](../../backend/prisma/migrations/20261025000000_enforce_domain_constraints/migration.sql), `lms_gaps`) via `npx prisma migrate deploy` from `backend/`. Never run `db push` or `reset` on a database with data to keep.
- PostgreSQL requires the `pgvector` extension (expected by `schema.prisma`).
- Regenerate Prisma Client after installing dependencies.
- Set `AUTH_TOKEN_SECRET` server-side (random, $\ge 32$ bytes). Never expose it to the frontend; legacy Base64 tokens are rejected.
- Seed `LEARNER`, `INSTRUCTOR`, and `ADMIN` roles; public registration never grants staff roles.
- AI providers: `OPENAI` (Responses API with `OPENAI_API_KEY`) or `JSON_HTTP` (`GRADING_PROVIDER_URL`, HTTPS except localhost, optional `GRADING_PROVIDER_KEY`). Without AI configured, essays route to instructors without fabricated scores.
- `GRADING_WORKER_ENABLED=false` disables the in-process poller (default `true`, disabled in `NODE_ENV=test`). The poller uses PostgreSQL outbox + lease without BullMQ. For production, run `npm run start:worker` separately and disable the poller in the API process.
- Speaking audio submissions require a `FileAsset` owned by the learner (validated by ID, never raw URLs/paths).

## HTTP Contracts

All domain IDs are UUIDs. Authenticated endpoints require `Authorization: Bearer <accessToken>`. Actor identity and permissions come strictly from the session and DB (`AccessService`)—never trust client-supplied `userId`/`learnerId`/`teacherId`. `ADMIN` cannot grade unless also assigned `INSTRUCTOR` via `CourseInstructor`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`; `GET /auth/me` |
| Courses | `GET /courses`, `/courses/:id`, `/courses/mine`; `POST /courses`; `PATCH /courses/:id` |
| Enrolment | `POST /courses/:id/enroll`, `/courses/:id/leave` |
| Content | `POST /courses/:id/chapters`, `/lessons`, `/activities`; `GET /courses/:id/lessons/:lessonId`; `POST /courses/:id/lessons/:lessonId/complete` |
| Assignments | `GET/POST /courses/:id/assignments`; `POST /courses/:id/assignments/:assignmentId/versions` |
| Attempts | `POST /assignments/:id/attempts`; `GET /attempts/:id`; `PUT /attempts/:id/draft` |
| Submissions | `POST /assignments/:id/submissions` (202); `GET /submissions/:id`; `GET /me/submissions` |
| Grading | `GET /grading-runs/:id`; `GET /submission-revisions/:id/assessment` |
| Configs | `POST /grading/rubrics` (instructor); `POST /grading/configs` (admin) |
| Re-grade AI | `POST /submission-revisions/:id/grading-runs` with UUID `requestKey` (assigned instructor) |
| Reviews | `GET /teacher/reviews`; `GET /reviews/:id`; `POST /reviews/:id/claim`, `/confirm`, `/resolve` |
| Publish/Appeal | `POST /assessments/:id/appeals`, `/publish` (`:id` is `AcceptedAssessment.id`) |
| Learning | `GET /me/skills`; `GET /me/recommendations` |

`/submission-revision/:id/assessment` remains as a legacy alias. `/grading/simulate/:submissionId` was removed.

## Frontend Flow

1. Sign in (`accessToken` expires in 15 min; refresh tokens rotate on each use with a 7-day TTL; logout revokes the session).
2. Create/resume attempt via `POST /assignments/:id/attempts` (timer starts here).
3. `GET /attempts/:id` returns pinned prompt/version, questions without answer keys, rubric, and current draft.
4. Autosave draft with `{ "lockVersion": 0, "payload": { "writingText": "..." } }`; send the updated `lockVersion` on subsequent saves.
5. Submit with `attemptId`. Resending the exact payload of the latest revision returns that revision without consuming quota; edited essays create a new revision within `maxRevisions`.
6. Poll `GET /submissions/:revisionId` (or `gradingRunId`) for processing state, then fetch official/provisional assessment from the assessment endpoint.

Writing payload:
```json
{ "attemptId": "<uuid>", "writingText": "Essay text" }
```
(`contentText` is accepted as an alias if identical to `writingText`.)

Objective quiz payload:
```json
{ "attemptId": "<uuid>", "itemResponses": [
  { "assessmentItemId": "<uuid>", "textAnswer": "student card" },
  { "assessmentItemId": "<uuid>", "optionIds": ["<uuid>"] }
] }
```
Unanswered items are saved as blank and scored `0`. Objective grading runs via the outbox, scores `TEXT_EXACT` (trim, `caseSensitive`, `collapseSpaces`, `maxWords`) and `EXACT_OPTION_SET`, and reports `RAW` marks and `maxScore` (never converted to IELTS bands).

Speaking payload:
```json
{ "attemptId": "<uuid>", "audioAssetId": "<owned-audio-asset-uuid>" }
```

## Authoring

- `POST /courses`: creates a `DRAFT` course (`title`, `description`, `completionPolicyJson`) and assigns the creator.
- `POST /courses/:id/lessons`: `title`, `contentText`, optional `summary`, `links`, `fileIds` (uploaded PDFs, max 10), `status`, `sectionId`, `afterItemId`. `PATCH` with `links` or `fileIds` replaces the corresponding list.
- `POST /courses/:id/activities`: `title`, `skillArea` (`WRITING`/`SPEAKING`), `promptText`, `instructions`, `difficulty` (1–5), `expectedMinutes` (1–240), `skillIds`, optional `status`, `sectionId`, `afterItemId`. Quizzes use `POST /courses/:id/quizzes`.
- **Files:** `POST /files` (`INSTRUCTOR`, multipart `file`, max 20 MB) accepts PDF, MP3, M4A, WAV, OGG, validated by file magic bytes rather than filename. `GET /files/:id` grants access to the uploader, admins, course instructors, enrolled learners (when the lesson is visible), and learners with a quiz attempt. Files live in `FILE_STORAGE_DIR`; DB tracks `FileAsset`. Unreferenced files removed from lessons/drafts are cleaned up; abandoned form uploads are not auto-purged.
- **Listening quizzes:** Require `audioFileId`; `promptText` holds the transcript. `GET /attempts/:id` returns `promptText: null` and `transcriptLocked: true` until submission (legacy audio-free Listening quizzes still show `promptText`).
- **Ordering:** `afterItemId` inserts after a sibling (`null` = start of section, omitted = end); backend renumbers positions (`position` still accepted for legacy clients). `PUT /courses/:id/items/order` reorders a section atomically (`409` on stale list).
- **Drafts & Versions:** Items/assignments default to `PUBLISHED` or accept `DRAFT` (hidden from learners, no notifications). Published items cannot revert to `DRAFT`; `DELETE /courses/:id/items/:itemId` deletes drafts only (`409` if assignments exist). `POST .../versions/:versionId/publish` publishes a draft version (`DELETE` removes an unpublished draft version and its empty assignment).
- **Assignments & Grading Configs:** `POST /courses/:id/assignments` pins `activityVersionId`, `rubricVersionId`, `mode` (`PRACTICE`/`GRADED`), `maxAttempts`, `maxRevisions`, ISO deadlines, and `releasePolicyJson`. `POST /grading/rubrics` accepts `TA`/`TR` + `CC`/`LR`/`GRA` (Writing) or `FC`/`LR`/`GRA`/`PR` (Speaking). `POST /grading/configs` creates immutable model/prompt configs.

## AI Gateway and Instructor Review

`OPENAI` uses Responses API Structured Outputs against the pinned schema. `JSON_HTTP` receives `{model, instructions, schema, settings, context}` (separating system instructions from `untrustedSubmission`) and returns:

```json
{
  "summary": "Feedback",
  "criteria": [
    {"code":"TR","score":6,"explanation":"..."},
    {"code":"CC","score":6,"explanation":"..."},
    {"code":"LR","score":6,"explanation":"..."},
    {"code":"GRA","score":6,"explanation":"..."}
  ],
  "findings": [{
    "code":"CC", "kind":"LOCAL", "skillId":"<optional-published-skill-uuid>",
    "explanation":"...",
    "anchors":[{"paragraphId":"<uuid-from-context>","exactQuote":"verbatim quotation"}]
  }]
}
```

`GLOBAL` findings may omit anchors; backend computes character offsets. Refusals/invalids (`{"status":"REFUSED"}` / `{"status":"INCOMPLETE"}`) are recorded in `ProviderAttempt` without creating `AiResult`. Gateway calls enforce timeout, size limits, and up to 3 transient retries; tests mock providers.

Instructors claim a review (`lockVersion`), then confirm with the assessment payload plus `lockVersion`, `reason`, and optional skill observations (`MET`/`PARTIAL`/`NOT_MET`/`NOT_OBSERVED`, never inferred from bands). Confirmation writes `ReviewDecision`, `TeacherResult`, `AcceptedAssessment`, and `AuditEvent` in one transaction while preserving the original AI output. `resolve` rejects appeals with a reason (or re-grades objective quizzes against a published answer key).

## Publication and Recommendations

`releasePolicyJson` supports `IMMEDIATE`, `AFTER_DUE_DATE`, `SCHEDULED` (`releaseAt`), and `MANUAL` (missing/unknown policies stay private). Only `TEACHER` and `ANSWER_KEY` create `AcceptedAssessment` records; unpublished replacements never hide current published results.

Skill projection keeps one current evidence row per `(Attempt, Skill)` (latest `revisionNo`), ignores `NOT_OBSERVED`, and uses 3 observations as an experimental `support` threshold (not calibrated mastery). Recommendations store profile, policy, candidate snapshots, score components, and reasons, filtering to enrolled, eligible, prerequisite-met items (max 3). This is a rule-based v1 policy with no empirical band-gain claim.

## Testing

- Run `npm run build`, `npm run lint`, and `npm test` (skips integration specs when `CORE_TEST_DATABASE_URL` is unset).
- Run `npm run test:integration` from `backend/` (creates a disposable `*_test` DB, migrates, seeds, tests real PostgreSQL constraints/transactions/concurrency with mocked AI, then drops the temp DB).
- `pgvector` and RAG tables exist for extensibility; RAG retrieval/explanations are not implemented in the MVP.
