# IELTS Evaluator Pro

Three-role IELTS preparation MVP (Student, Instructor, Admin). Core workflow: Writing Task 2 submission → evidence-anchored feedback → instructor confirmation → skill profile → targeted practice recommendation → revision or new-topic transfer.

**Live demo:** https://ielts-hcmut.indiasouthcentral.cloudapp.azure.com. Sign in with the demo accounts below; the password is shared separately. For deployment steps, see [docs/guides/deployment.md](docs/guides/deployment.md#azure-demo).

## Local Development

Requires Node.js 24 and PostgreSQL with `pgvector`. Use an existing PostgreSQL instance or start the development database on port `5433` via `docker-compose.yml`:

```powershell
# Only needed if PostgreSQL is not already running
docker compose up -d postgres

cd backend
npm ci
# Create backend/.env only if missing; keep existing database settings.
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

Edit `backend/.env`: point `DATABASE_URL` to your database and set `AUTH_TOKEN_SECRET` to a random string of at least 32 bytes. Then run:

```powershell
# backend
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run start:dev
```

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Frontend: http://localhost:5173. API: http://localhost:3000. DB healthcheck: http://localhost:3000/health. The background worker runs inside the API process during `start:dev`, so no separate worker terminal is needed.

Do not run migrations against a database with important data without a backup. `db:seed` uses upserts, preserves matching records, and never resets existing account passwords.

## Demo Accounts

On a freshly seeded database, the shared password is `IeltsDemo123!` (or `DEMO_PASSWORD` at seed time). Re-running the seed does not overwrite passwords of existing accounts.

| Role       | Email                        | Where to Start                                  |
| ---------- | ---------------------------- | ----------------------------------------------- |
| Student    | `student.an@ielts.example`   | Courses → Writing Clinic; Skills and next steps |
| Student    | `student.binh@ielts.example` | Same course with an independent profile/history |
| Instructor | `teacher@ielts.example`      | Review queue; Course authoring                  |
| Admin      | `admin@ielts.example`        | Administration; AI configuration                |

The base seed installs a Reading course and **[Demo] Writing Clinic: evidence to transfer** (6 Writing skills, 1 Reading skill, 6 activities). Rubric descriptors are teaching samples rather than calibrated official IELTS scales. Attempts, scores, and skill evidence are generated through real usage; the seed does not fabricate learning outcomes.

## Optional Course Content Seed

`npm run db:seed:content` (from `backend/` after `db:seed`) adds 4 IELTS courses: Academic Reading, Academic Writing, Listening, and Speaking. Each has 4 chapters with lessons, embedded YouTube videos, and links to official free practice tests (British Council, ielts.org); Reading and Listening also include 4 auto-graded quizzes and 4 skills. Passages, transcripts, and questions are team-authored in IELTS format without copying copyrighted exams. Courses are owned by `teacher@ielts.example`. Re-running skips existing course names and creates no accounts.

## Test Data (Local / Staging Only)

`npm run db:reset:test` (from `backend/`) **wipes the configured database**, reapplies migrations, runs the base seed, and executes `prisma/seed-test.ts`. Use only on dev databases—never in production. Leave `DEMO_GRADING_PROVIDER` unset so Writing submissions enter the instructor review queue. The test seed invokes real application services (submit → claim/confirm → publish; answer-key quiz grading), so scores, skill evidence, notifications, and audit events come from real workflows. Re-running `npm run db:seed:test` on an already-seeded test DB exits safely.

| Email                          | Role       | Test Scenario                                                                                     |
| ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------- |
| `admin@ielts.example`          | Admin      | Instructor applications, content reports, analytics, audit log, instructor assignments            |
| `teacher@ielts.example`        | Instructor | Review queue (Bình pending, Chi claimed), pending reports, discussions, authoring & quiz builder  |
| `teacher.lan@ielts.example`    | Instructor | Owns IELTS Listening Starter; Writing Clinic reviewer; graded Dung's submission                   |
| `student.an@ielts.example`     | Learner    | Official scores, skills, recommendations; completed Reading Foundations; Continue learning        |
| `student.binh@ielts.example`   | Learner    | Pending submission; blocked from Reading Intermediate by unmet prerequisite                       |
| `student.chi@ielts.example`    | Learner    | Submission under review; enrolled in Listening Starter; moderation reporter                       |
| `student.dung@ielts.example`   | Learner    | Official Transfer result with a pending appeal                                                    |
| `student.em@ielts.example`     | Learner    | New learner enrolled only in Listening Starter                                                    |
| `applicant.minh@ielts.example` | Learner    | Pending instructor application                                                                    |
| `suspended@ielts.example`      | Learner    | Suspended account (login rejected)                                                              |

Seeded courses: Reading Foundations, Writing Clinic, **IELTS Reading Intermediate** (requires Foundations; includes hidden chapter/item; 2 quizzes, one due within 24h after seeding), **IELTS Listening Starter** (owned by Lan), and **IELTS Speaking Lab (draft)**.

## Enabling Live AI

The backend supports `OPENAI` (Responses API) and `JSON_HTTP` for custom gateways. Configure keys **server-side only** per `backend/.env.example` and restart both API and worker. Never expose keys to the frontend or Git.

An Admin opens **Grading setup**, clicks **Set up AI** (or **Change**) on the Writing Task 2 rubric, selects a provider, supported model ID, and prompt code (prompt version auto-increments). New submissions use the new config; older runs retain their pinned config. Without AI configured, submissions route to `AI_NOT_CONFIGURED` for manual grading.

The OpenAI adapter uses [Responses API Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). The backend validates criteria, bands, skills, and verbatim quotes; AI feedback never becomes an official score or skill evidence on its own. Quality flags only route submissions to instructors.

## Testing and Deployment

All documentation is indexed in [docs/README.md](docs/README.md).

- [MVP Demo & Operations Guide](docs/guides/mvp.md): role walkthroughs, configuration, worker behaviour, and current limits.
- [Docker / HTTPS Deployment](docs/guides/deployment.md): isolated API, worker, frontend, migration, PostgreSQL, and Caddy; Azure for Students VM setup.
- [Evaluation](docs/evaluation/evaluation.md): dev/holdout protocol, MAE, evidence checks, latency/tokens, and recommendation baselines.
- [Proposal](docs/proposal/proposal.md).
- [Completion Plan (23 Nov–13 Dec 2026)](docs/planning/completion-plan.md): CO3103 tasks, ownership, and milestones.

```powershell
# backend
npm test
npm run test:integration
npm run build
npm run lint
# with local API running and seeded
npm run test:smoke

# frontend
npm run build
npm run lint
node scripts/session-check.mjs
node scripts/catalog-check.mjs
node scripts/instructor-check.mjs
node scripts/student-learning-check.mjs
node scripts/course-completion-check.mjs
node scripts/discussion-check.mjs
node scripts/lms-gaps-check.mjs
```

`test:integration` creates a temporary local database ending in `_test`, applies migrations, seeds, runs specs, and drops that temporary database (requires DB-creation privileges; never resets the project DB). `test:smoke` logs in/out three demo accounts and reads APIs; `/me/skills` and `/me/recommendations` may persist a profile snapshot and run without creating attempts or consuming quota.

Code and automated tests do not replace live AI evaluation, independent expert ratings, or real-learner studies. No MAE or band-gain claim is made from synthetic fixtures.
