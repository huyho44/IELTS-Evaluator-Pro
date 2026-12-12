# MVP Verification Guide

## Implemented Scope

| Flow                | Code and UI Coverage                                                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LMS & 3 roles       | Register/login/refresh/logout, public catalogue, enrolment, lessons, scroll/completion progress, course completion check                                  |
| Administration      | Account directory, role/status updates with reason & audit, last-admin protection, instructor approvals, course assignments                               |
| Authoring           | Create/publish/hide courses, chapters, text/link/PDF lessons, Writing/quiz activities, assignment versions, rubrics, prompts, AI configs                  |
| Writing             | Version-pinned prompts, draft `lockVersion`, time limits/deadlines, immutable revisions, attempt history, same-attempt revisions                          |
| Feedback            | Processing status, policy-gated provisional AI feedback, official scores, paragraph-quoted findings, review requests, appeals                             |
| Instructor          | Status/history review queue, claim/release, evidence checks, decisions & skill observations, publication, correction reopens                                |
| Skills & next steps | Published accepted results only, `UNKNOWN` vs. weak distinction, opportunity deduplication across revisions, prerequisites, version pinning               |
| Background jobs     | PostgreSQL transactional outbox, lease & CAS token, bounded retries/backoff, crash recovery, no fabricated scores on provider failure                     |
| Monitoring & eval   | Role-scoped grading reports, token/latency/error stats, offline/live runner, MAE/coverage/anchors, fixed-path & lowest-criterion baselines                |
| Packaging           | Docker API/worker/frontend, single-run migration, private PostgreSQL, Caddy HTTPS                                                                         |

The primary focus is **Writing Task 2**. Speaking audio recording UI, full Listening/Reading question banks, and RAG explanations are outside this MVP; demo Reading/Listening quizzes are auto-graded by answer key. Background jobs use PostgreSQL directly without Redis.

## End-to-End Demo Script

1. Sign in as Student `student.an@ielts.example`. Open Courses → **[Demo] Writing Clinic: evidence to transfer** (An and Bình are pre-enrolled; new accounts enrol from the course page).
2. Open **Diagnostic: public transport**, start an attempt, write an essay, and click **Save draft**. Reload to confirm draft persistence. Submit to create an immutable revision.
3. If an AI provider is configured, watch the status update. Valid, unflagged AI output appears provisionally only on `PRACTICE` tasks per release policy; `GRADED` and flagged runs wait for an instructor. Without AI configured, submissions enter `AI_NOT_CONFIGURED` with no fabricated score.
4. Sign in as Instructor `teacher@ielts.example` in another session. Open **Review queue** and claim An's submission. Review the essay, rubric, and optional AI draft. Enter all four 0.5-step bands, rationale, summary, findings, and skill observations (AI scores never auto-fill teacher decisions).
5. For `LOCAL` findings, pick a valid paragraph and verbatim quote (invalid quotes or skill IDs are rejected). Confirm to create `TeacherResult`; `MANUAL` policy requires clicking **Publish**, while `SCHEDULED`/`AFTER_DUE_DATE` wait for the worker.
6. Return to Student view and open feedback or notifications. Only published official results update **Skills and next steps**. Insufficient observations stay uncalibrated; bands are never inferred from skill strength.
7. Open a recommended activity. The server re-checks enrolment, pinned versions, quota, deadlines, and prerequisites (`DIAGNOSTIC` bypasses prerequisites for initial evidence). Return to the original attempt → **Write a new revision** (keeps the same learning opportunity without inflating counts).
8. Complete **Transfer: remote work on a new topic** from the course page (`GRADED`, creating a new learning opportunity).
9. Submit a learner **Appeal** with a reason from an official result. As Instructor, inspect the reason and either confirm a replacement decision or **Reject appeal with reason**. The current official score stays visible until a replacement is published.
10. Filter Instructor queue by **CONFIRMED** to view history. **Open a correction review** creates a new review while keeping prior decisions; **Release claim** returns a case to the queue. Self-grading is blocked.

To demonstrate personalisation, submit essays for An and Bình, confirm different skill observations, and compare their recommendations and reasons. Never use synthetic fixture IDs to claim empirical learning gains.

## Administration and Authoring

- **Admin → Administration:** Manage accounts/roles, instructor applications, course-instructor assignments, and skills/prerequisites. Self-approval and cyclic prerequisites are rejected.
- **Instructor → Course authoring:** Create courses, chapters, lessons, Writing activities, quizzes, and rubric-linked assignments. Publishing a course requires at least one published item. Only assigned instructors can edit course content; Admins can view the catalogue and configure AI, but cannot grade unless also assigned as `INSTRUCTOR`.
- **AI Configs:** Create new configs rather than mutating historical ones. Keys live in API and worker environment variables (`OPENAI` uses Responses Structured Outputs; `JSON_HTTP` receives `{provider, model, instructions, schema, settings, context}` and returns `{assessment, usage: {input_tokens, output_tokens}}`).
- The demo Writing course has 6 activities (up to 5 attempts and 4 revisions each). Its rubric is a teaching sample and must be replaced with an expert-reviewed rubric before quality benchmarking.

## Local Production Run

```powershell
cd backend
npm run build
# API terminal (when running a separate worker)
$env:GRADING_WORKER_ENABLED='false'
npm run start:prod
# Worker terminal (same .env)
npm run start:worker
```

Build entrypoints: `dist/main.js` and `dist/worker.js`. `/health` checks database connectivity. `/grading-report` shows platform-wide metrics to Admins (Instructors redirect to the review queue), with latency/token/error aggregates over the latest 500 provider calls.

The worker polls every 3 s with a 120 s lease, 45 s provider timeout, and up to 3 attempts with backoff. Always rebuild before restarting the worker, and ensure AI keys are set in the worker environment.

## Items Requiring External Input

- Live AI execution requires a configured provider key/model; manual grading works without one.
- Independent expert-rated essays, a reviewed rubric, and dev/holdout splits are required to measure MAE, feedback quality, and recommendation relevance (see [evaluation.md](../evaluation/evaluation.md); synthetic fixtures do not prove accuracy).
- Compose/HTTPS syntax is verified; live VPS deployment requires Docker, DNS, and TLS setup (see [deployment.md](deployment.md)).
- Interactive browser walkthroughs and participant pilots remain necessary before claiming pedagogical effectiveness.
