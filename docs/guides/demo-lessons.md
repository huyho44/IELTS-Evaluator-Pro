# Demo Data for Courses and Lessons

From the repository root in PowerShell:

```powershell
cd backend
npm.cmd ci
# Configure DATABASE_URL in backend/.env and apply migrations if needed.
npm.cmd run db:seed
npm.cmd run start:dev
```

In a second terminal, run `cd frontend`, `npm.cmd ci`, `npm.cmd run dev`. Open Courses → `[Demo] IELTS Reading Foundations`. The course includes an existing practice activity and two chapters (*Reading basics*, *Finding details*) with *Skimming* and *Scanning* `TEXT` lessons seeded from real API-created content.

Seed behaviour and safety:
- Base records use `upsert` with `update: {}`.
- Chapters and lessons use deterministic `fixtureId`s (`100`/`101` for chapters, `110`/`111` for lessons, `120`/`121` for materials) when absent, or reuse matching API-created records.
- If duplicate candidates or conflicts exist, the seed aborts and rolls back the transaction without overwriting content or progress. Do not hardcode fixture IDs in the frontend, and do not run concurrent seed processes.
- On failure, inspect chapters at positions 1/2 and lessons at positions 10/20 before retrying—do not reset the database.

Session and progress behaviour:
- `App.tsx` passes `accessToken` and `onSessionExpired` to `LessonPage` to handle `401` responses cleanly.
- Learners must be enrolled (`ACTIVE` or `COMPLETED`); seeding creates missing enrolments without reactivating `LEFT` ones.
- `GET` lesson returns `progress` (defaulting to `NOT_STARTED`); `POST .../complete` persists `COMPLETED` and `completedAt` in PostgreSQL rather than `localStorage`.

Verify lesson seeding: `npx.cmd vitest run prisma/seed-lessons.spec.ts`.
