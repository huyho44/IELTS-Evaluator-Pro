# IELTS Evaluator Pro Completion Plan (23 Nov – 13 Dec 2026)

## Context

Compares the CO3103 brief (`proposal_EN (1).pdf`, §§4, 6, 8.4, 13) against codebase `HEAD 40c8a0d`.

**Already in place:**
- Writing Clinic MVP: 3-role LMS, async AI grading via PostgreSQL outbox (mock-tested), instructor review/appeal/publication, skill profiles, and explainable recommendations (Directions 4 + 2).
- English UI across all three role workspaces.

**Mandatory gaps remaining at plan start:**
- Missing LMS features (A0–A11), public deployment accessible to graders, E2E flow test, CI, and quantitative evaluation evidence.
- **Deadline:** 23:59 Sun 13 Dec 2026 (-20%/day late penalty). Report, slides, and demo in English.

### Agreed Decisions
- **Deploy:** VPS + Docker Compose (`compose.mvp.yml` + Caddy).
- **CI:** GitHub Actions (lint, build, test; no auto-deploy).
- **AI & Email:** Shared team OpenAI API key and Gmail SMTP account. Manual grading fallback when AI is unconfigured.
- **MAE benchmark:** Public Task 2 dataset.
- **Files & Speaking:** MinIO/local storage; manual Speaking review.
- **Cut order if behind schedule:** Mandatory LMS > File upload > RAG > Speaking/Listening (cut first).

## Initial Role Allocation

| Member | Primary Role |
|---|---|
| Hồ Quốc Huy | Team leader, PR review, bug fixes, VPS deploy, live AI & evaluation, RAG backend |
| Nguyễn Gia Hùng | Auth/notifications/overview/quiz APIs, MinIO, dataset preparation |
| Phạm Hoàng Hải | Sole migration author; discussions/moderation/prerequisites/analytics/audit APIs, Speaking |
| Phạm Quang Huy | Instructor/Admin FE (moderation, notifications, analytics/audit, authoring, quiz, RAG UI) |
| Lê Đoàn Hoàn Hải | Learner FE (discussions, prerequisites, dashboard, courses, Speaking/Listening) |
| Đào Nguyên Hưng | Forgot password FE, file/video UI, GitHub Actions CI, Playwright E2E |

**Process:** One GitHub issue per task, `feat/<module>-<task>` branches, Conventional Commits, PR reviews by Quốc Huy, weekly Google Doc updates with issue/PR links.

## A. Mandatory LMS Gaps

> **Update 25/11:** Part A (A0–A11) was implemented by **Hồ Quốc Huy** (with Claude assistance for explanations, suggestions, and review) across separate `feat/...` branches/PRs so other members could focus on B, C, and D.

- **A0. Migration `lms_gaps`:** `PasswordResetToken`, `CoursePrerequisite` (acyclic check), `Chapter`/`LearningItem` hidden status, `Notification.dedupe_key`.
- **A1. Password recovery (§4.1):** `nodemailer` SMTP (`SMTP_*`, `APP_BASE_URL`), `POST /auth/forgot-password` (HTTP 202, rate-limited), `POST /auth/reset-password` (30-min single-use hash, revokes sessions), `POST /auth/change-password` (HTTP 400 on wrong current password), audit events, `scrypt` reuse, plus `ForgotPasswordPage`, `ResetPasswordPage`, and `ProfilePage`.
- **A2. Discussions / Q&A (§4.5, §3):** `discussions/` module (`GET/POST /courses/:id/threads`, `GET /threads/:id`, `POST /threads/:id/posts`, `PATCH /posts/:id`, `POST /threads/:id/lock`), `AccessService` checks, reply notifications, `CourseDetailPage` tab, `LessonPage` Q&A.
- **A3. Content moderation (§4.5):** `ModerationReport` (`POST /moderation/reports`, `GET /moderation/reports`, `POST /moderation/reports/:id/resolve` with reason + audit), Report button, `/admin/moderation`.
- **A4. Notifications (§4.5):** `NEW_CONTENT` on publish (`createMany`), `DEADLINE_SOON` worker poller (24 h window, deduplicated), `POST /notifications/read-all`, typed icons/labels.
- **A5. Course prerequisites (§4.2):** Cycle check reusing `management.service.ts` logic, HTTP 409 in `enrollCourse` when unmet, prerequisite UI in `CourseDetailPage` and `AuthoringPage`.
- **A6. Continue learning & progress (§4.3):** `LessonProgress.lastAccessedAt`/`lastPositionJson`, `GET /me/learning-overview`, redesigned Learner dashboard with *Continue learning* (removed unused `MyEnrolledCourses.tsx` on 23/11).
- **A7. Analytics & audit log (§4.6):** `GET /admin/analytics` (per-course enrolment, completion, active learners, submissions, criterion averages, review backlog; instructor course-scoped) and `GET /admin/audit-events` (filtered, paginated), plus `/admin/analytics` and `/admin/audit`.
- **A8. Edit & hide content (§4.2):** `PATCH` for chapters/lessons/activities (title, content, order, publish/hide), preserving old attempts/evidence, UI in `AuthoringPage`.
- **A9. Auto-graded quiz authoring (§4.4):** Quiz APIs (`Question`, `QuestionVersion`, `QuestionOption`, `AnswerKeyVersion/Entry`), wired into Reading answer-key grading (foundation for Listening in C3).
- **A10. Course instructors display (§4.2):** Return assigned instructors in `GET /courses/:id` and display on `CourseDetailPage`.
- **A11. Cleanup:** Replace `Promise.all` inside `management.service.ts` transaction with sequential queries, fix `PrivateRoute.tsx` loading, remove committed `.pyc` files, fix `LessonPage.tsx` indentation.

## B. Advanced Components & Evaluation (Quốc Huy, Gia Hùng)

- **B1. Live AI:** Server-side team OpenAI key with spend cap, Responses Structured Outputs model, Admin AI config, and end-to-end run per `docs/guides/mvp.md`.
- **B2. Public dataset (Gia Hùng, by 29/11):** Licensed Task 2 dataset converted to JSONL (`labelSource: "public-dataset"`), split by `opportunityGroup` into dev/holdout, paraphrased rubric JSON, kept out of Git in `backend/private/`.
- **B3. Grading benchmark (W49):** Compare baseline structured prompt vs. proposed pipeline on holdout (`evaluate-writing.ts --live --max-items 30`), reporting MAE, large errors, coverage, anchor validity, latency, and tokens.
- **B4. Recommendation benchmark (W49):** Export real `proposedIds` for $\ge 2$ learner profiles vs. fixed-path and lowest-criterion baselines; single team member acting as instructor scores relevance independently with limits documented.
- **B5. Reporting:** Document quality gate, teacher confirmation, appeals, correction reviews, OpenAI usage, and third-party dataset caveats.

## C. Extensions (Priority Order)

- **C1. Files & video lessons (BE: Gia Hùng, FE: Nguyên Hưng; W48–W49):** File upload/storage (`POST /files`, `GET /files/:id`), `TEXT`/`URL`/`FILE` lesson materials, YouTube/`<video>` embeds on `LessonPage` (supporting "$\ge 2$ material types").
- **C2. RAG feedback explanations (BE: Quốc Huy, FE: Quang Huy; W49):** Ingest published materials into `KnowledgeDocumentVersion`/`KnowledgeChunk` (`pgvector`), `POST /findings/:id/explanations` with access filtering and citations, Explain button in `WritingFeedbackPanel`.
- **C3. Speaking / Listening (BE: Hoàng Hải, FE: Hoàn Hải; W50; cut first if late):** `MediaRecorder` audio upload + `SPEAKING_MANUAL` review; Listening quiz audio attachment.

## D. Quality, Deployment, and Hand-Over

- **D1. GitHub Actions CI (Nguyên Hưng, W48):** Lint, build, `npm test`, `test:integration` (`pgvector`), frontend checks on PR/push.
- **D2. Playwright E2E (Nguyên Hưng, W49):** Main Writing clinic flow (submit → claim/confirm/publish → learner feedback/recommendations) on seeded local stack.
- **D3. VPS Deployment (Quốc Huy):** Deploy `compose.mvp.yml` (`--profile https`) with Caddy TLS, rotate `DEMO_PASSWORD`, test backup/restore, update on merge.
- **D4. Logging & observability:** Request IDs, uniform error shape, no full essay logging; `/grading/report` operational metrics.
- **D5. Testing & acceptance (W50, 9–11/12):** Unit specs per service, integration tests for new flows, IDOR/role checks, mobile layout check, 3-role browser walkthrough on deployed URL.
- **D6. Hand-over package (W50, §8.4, English):** Final report with traceability matrix, API/data model docs, test & evaluation reports, README/deployment guide/demo accounts, slides/demo script/backup video, Google Doc/issues/PRs, and submission email (§10.7).

## Timeline

| Dates | Milestone & Done Criteria |
|---|---|
| 23–24 Nov | Merge A0 migration; create issues for all 6 members; provision API key, VPS, team Gmail |
| 25–29 Nov (W48) | Merge A1–A11; green CI (D1); public URL (D3); B2 dataset ready; start C1 |
| 30 Nov – 6 Dec (W49) | Complete C1 & C2; D2 E2E; B1, B3, B4 metrics; update deployment |
| 7–8 Dec | C3 if on track; **feature freeze 23:59 8 Dec** |
| 9–11 Dec | D5 acceptance, fix blockers, demo rehearsal |
| 11–13 Dec | D6 report, slides, video; verify all links/accounts; **submit before 23:59 13 Dec** |

## Verification Checklist

- **Per PR:** Green CI (lint, build, unit, integration, frontend checks).
- **Pre-submission:** `npm test`, `npm run test:integration`, `npm run test:smoke` (deployed URL), `npx playwright test`; manual checks for SMTP reset link (single-use), prerequisite 409 block, moderation post hiding, deduplicated `NEW_CONTENT`/`DEADLINE_SOON` notifications, unauthorized file 403/404, auto-graded quiz marks, and RAG citations/limits.
- **Brief §13 minimum bar:** 3-role login on public URL, complete 3-role flows, advanced demo + evaluation evidence, zero data-loss or privilege-escalation bugs, full source/seed/docs/reports hand-over, and updated Google Doc.
