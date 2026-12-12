# Student & Auth Interim Check Record (28 Oct 2026)

## Changes Implemented

- Moved `BrowserRouter` outside the loading gate so `signIn()` no longer unmounts active forms; Login/Register guard already-signed-in users and preserve internal return URLs.
- Kept `requestToken` stable across token refreshes so active workspace effects/keys do not remount or lose unsaved drafts. Fetches always use the latest access token; generation counters discard stale responses; concurrent refreshes are coalesced; transient network/5xx failures preserve the session with retry, while rejected refresh tokens clear it.
- Routed sign-out through public `/logout` before navigating to `/courses`, preventing page guards from redirecting back to `/login`.
- Updated navbar (`Courses`, `My practice attempts`, role-aware account menu, guest sign-in/up; hidden unimplemented placeholders), responsive course/enrolment/lesson/practice/history/result views, keeping `RAW` marks and `FINISHED` status alignment with `AttemptStatus`.

## Verified Checks

- Frontend `build`, `lint`, `node scripts/session-check.mjs`, `git diff --check`.
- Session regressions (mocked): login without remount, safe return URLs, invalid storage handling, stale 401 after user switch, concurrent refresh coalescing, stable token keys, 503 resilience, late refresh after logout, rejected refresh cleanup, logout error handling.
- Browser checks (1440 px desktop, 390 px mobile): guest catalogue/detail, opening a lesson then signing in as Bình to resume without reload, F5 session restore, lesson switching preserving `Completed` badges, Bình's history showing `Official RAW 2/2`, invalid login error recovery, An accessing Bình's attempt returning `403` without leaking answers or clearing session, Escape/outside-click menus, and zero horizontal overflow across tested viewports.

## Not Verified with Write Operations

- Did not re-mark completion, enrol, register new accounts, save live drafts, or submit new attempts in this pass.
- Did not simulate 15-minute access-token expiry or real backend network drops in the live browser (covered by `session-check.mjs`).
- Instructor/publication workflows were outside this check's scope.

## Repeatable Demo Checklist

1. As guest, open a course and lesson, sign in as Bình: lesson content renders immediately.
2. Switch lessons, return, and refresh (F5): `Completed` persists from the API without fake toast banners.
3. Open `My practice attempts` → submitted attempt: answers and `RAW 2/2` persist across F5.
4. Sign out via account menu (returns to guest catalogue); sign in as An and open Bình's attempt URL → `403`.
5. Verify Courses/logo always return to catalogue; mobile menu closes on Escape and outside click.
6. Check Register form validation/UI only when avoiding new test-account creation.

## Files Touched (under `frontend/`)

- `src/App.tsx`, `src/components/StudentNavbar.tsx`, `src/pages/Dashboard.tsx`
- `src/features/auth/`: `session.ts`, `components/AuthLayout.tsx`, `LoginForm.tsx`, `RegisterForm.tsx`, `pages/LoginPage.tsx`, `RegisterPage.tsx`, `services/authApi.ts`
- `src/features/courses/`: `CompletionBadge.tsx`, `AttemptStatusBadge.tsx`, `CourseCard.tsx`, `CourseDetailPage.tsx`, `CourseEnrollmentPanel.tsx`, `LessonPage.tsx`, `PracticePage.tsx`, `PracticeAttemptPage.tsx`, `PracticeHistoryPage.tsx`, `PracticeAssessmentPanel.tsx`
- `scripts/session-check.mjs`; this note at `docs/testing/interim-student-checks.md`.

Removed dead `EnrollmentDevPage.tsx` and `mockCourses.ts` (`catalog-check.mjs` uses `scripts/fixtures/catalog.ts` for pagination tests up to 14 courses without polluting live UI). Kept `MyEnrolledCourses.tsx` temporarily while unrouted.

## Final UI Polish Decisions

- Replaced Practice dropdown with direct `My practice attempts` link; active items underlined in blue; placeholder items marked *Coming soon*; bell icon indicates notifications pending backend wiring.
- Login/Register derive course back-links only from valid course UUID return URLs (falling back to *Back to courses* for attempt UUIDs).
- Frontend pagination displays 6 courses/page over `GET /courses` (up to 100 returned); search/filter resets page to 1.
