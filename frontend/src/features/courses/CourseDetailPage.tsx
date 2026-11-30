import CompletionBadge from "./CompletionBadge";
import { type MouseEvent, useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import DiscussionBoard from "../discussions/DiscussionBoard";
import ReportButton from "../moderation/ReportButton";
import { useSession } from "../auth/session";
import {
  getCourseDetail,
  type CourseDetail,
  type CourseLearningItem,
} from "./courseDetailApi";
import CourseEnrollmentPanel from "./CourseEnrollmentPanel";
import type { EnrollmentStatus } from "./enrollmentsApi";
import {
  getSyllabusStorageKey,
  readStoredOpenSectionIds,
  writeStoredOpenSectionIds,
} from "./syllabusStorage";
import { SKILL_AREA_BADGES } from "../../lib/skillTone";


function formatSkillArea(area: string) {
  return area.charAt(0).toUpperCase() + area.slice(1).toLowerCase();
}

function SyllabusItems({ items }: { items: CourseLearningItem[] }) {
  const { courseId } = useParams<{ courseId: string }>();

  if (items.length === 0) {
    return (
      <p className="px-3 py-4 text-sm text-slate-500">
        No published content in this chapter yet.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-slate-200">
      {items.map((item) => {
        const skillArea = item.practiceActivity?.skillArea;
        const isLesson = item.kind === "LESSON";
        const targetPath =
          courseId && (isLesson || item.kind === "PRACTICE")
            ? `/courses/${encodeURIComponent(courseId)}/` +
              (isLesson ? "lessons" : "practices") +
              `/${encodeURIComponent(item.id)}`
            : null;

        const rowBody = (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    isLesson
                      ? "bg-brand-50 text-brand-600"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {isLesson ? (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                    </svg>
                  ) : (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <path d="m9 14 2 2 4-4" />
                    </svg>
                  )}
                </span>
                <div className="min-w-0 break-words text-sm font-semibold text-slate-900">
                  <span className={targetPath ? "text-brand-700 group-hover/item:underline" : ""}>
                    {item.title}
                  </span>
                  {isLesson
                    ? item.progress?.status === "COMPLETED" && (
                        <div className="mt-1.5">
                          <CompletionBadge />
                        </div>
                      )
                    : item.kind === "PRACTICE" &&
                      item.practiceCompleted === true && (
                        <div className="mt-1.5">
                          <CompletionBadge />
                        </div>
                      )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                {skillArea && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      SKILL_AREA_BADGES[skillArea] ??
                      "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {formatSkillArea(skillArea)}
                  </span>
                )}
                <span
                  className={
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold " +
                    (isLesson
                      ? "bg-brand-50 text-brand-700"
                      : "bg-amber-50 text-amber-800")
                  }
                >
                  {isLesson ? "Lesson" : "Practice"}
                </span>
              </div>
            </div>

            {item.lesson?.summary && (
              <p className="mt-1.5 pl-9 text-xs leading-5 text-slate-600">
                {item.lesson.summary}
              </p>
            )}
          </>
        );

        return (
          <li key={item.id}>
            {targetPath ? (
              <Link
                to={targetPath}
                className="group/item block min-h-11 px-3.5 py-3.5 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
              >
                {rowBody}
              </Link>
            ) : (
              <div className="px-3.5 py-3.5">{rowBody}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

type CourseDetailPageProps = {
  accessToken?: string | null;
};

export default function CourseDetailPage({
  accessToken = null,
}: CourseDetailPageProps) {
  const { courseId } = useParams<{ courseId: string }>();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [enrollmentStatus, setEnrollmentStatus] =
    useState<EnrollmentStatus | null>(null);
  const [openSectionsByKey, setOpenSectionsByKey] = useState<{
    key: string;
    ids: string[];
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCourse() {
      setLoading(true);
      setError("");
      setCourse(null);

      try {
        if (!courseId) {
          throw new Error("The course link is invalid.");
        }

        const data = await getCourseDetail(
          courseId,
          controller.signal,
          accessToken,
        );

        if (!controller.signal.aborted) {
          setCourse(data);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load course details.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadCourse();

    return () => controller.abort();
  }, [courseId, reloadKey, accessToken]);

  const sections = [...(course?.sections ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const validSectionIds = sections.map((section) => section.id);
  const syllabusStorageKey = course
    ? getSyllabusStorageKey(course.id, userId)
    : null;
  const resolvedOpenSectionIds = !syllabusStorageKey
    ? []
    : openSectionsByKey?.key === syllabusStorageKey
      ? openSectionsByKey.ids.filter((id) => validSectionIds.includes(id))
      : (readStoredOpenSectionIds(syllabusStorageKey, validSectionIds) ??
        (validSectionIds.length > 0 ? [validSectionIds[0]] : []));

  function handleToggleSection(
    event: MouseEvent<HTMLElement>,
    sectionId: string,
  ) {
    event.preventDefault();
    if (!syllabusStorageKey) return;
    const currentlyOpen = resolvedOpenSectionIds.includes(sectionId);
    const nextIds = currentlyOpen
      ? resolvedOpenSectionIds.filter((id) => id !== sectionId)
      : [...resolvedOpenSectionIds, sectionId];
    setOpenSectionsByKey({ key: syllabusStorageKey, ids: nextIds });
    writeStoredOpenSectionIds(syllabusStorageKey, nextIds);
  }

  const items = [...(course?.learningItems ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  const sectionIds = new Set(sections.map((section) => section.id));

  const otherItems = items.filter(
    (item) => item.sectionId === null || !sectionIds.has(item.sectionId),
  );

  const lessonItems = items.filter((item) => item.kind === "LESSON");
  const lessonCount = lessonItems.length;
  const practiceCount = items.filter((item) => item.kind === "PRACTICE").length;
  const skillAreas = Array.from(
    new Set(
      items
        .map((item) => item.practiceActivity?.skillArea)
        .filter((area): area is string => Boolean(area)),
    ),
  );
  const hasLessonProgress =
    lessonCount > 0 && lessonItems.some((item) => item.progress != null);
  const completedLessons = lessonItems.filter(
    (item) => item.progress?.status === "COMPLETED",
  ).length;
  const lessonProgressPct =
    lessonCount > 0 ? Math.round((completedLessons / lessonCount) * 100) : 0;

  // Discussion deep links: ?thread=<id>#discussion (used by notifications).
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const threadId = searchParams.get("thread");
  const selectThread = useCallback(
    (id: string | null) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id) next.set("thread", id);
          else next.delete("thread");
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );
  const courseLoaded = Boolean(course);
  useEffect(() => {
    if (courseLoaded && location.hash === "#discussion")
      document.getElementById("discussion")?.scrollIntoView();
  }, [courseLoaded, location.hash]);

  return (
    <div className="student-surface-overview min-h-[calc(100vh-4rem)]">
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link
        to="/courses"
        className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-brand-600 hover:underline"
      >
        ← Back to courses
      </Link>
      {loading ? (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-white p-8 text-slate-500"
        >
          Loading course details...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-white p-8"
        >
          <h1 className="text-xl font-bold text-slate-900">
            Unable to open this course
          </h1>

          <p className="mt-3 text-sm text-red-700">{error}</p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Try again
            </button>

            <Link
              to="/courses"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to courses
            </Link>
          </div>
        </div>
      ) : course ? (
        <>
          <h1 className="break-words text-2xl font-bold text-slate-900 sm:text-[28px]">
            {course.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {skillAreas.map((area) => (
              <span
                key={area}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  SKILL_AREA_BADGES[area] ?? "bg-slate-100 text-slate-700"
                }`}
              >
                {formatSkillArea(area)}
              </span>
            ))}

            <span
              className={
                "rounded-full px-3 py-1 text-xs font-semibold " +
                (course.enrollmentOpen
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-600")
              }
            >
              {course.enrollmentOpen
                ? "Open for enrollment"
                : "Enrollment closed"}
            </span>

            <span className="text-sm text-slate-600">
              {course.instructors?.length
                ? `${course.instructors.length === 1 ? "Instructor" : "Instructors"}: ${course.instructors
                    .map((instructor) => instructor.displayName)
                    .join(", ")}`
                : `By ${course.creator.displayName}`}
            </span>
            {session && (
              <ReportButton
                targetType="COURSE"
                targetId={course.id}
                label="Report course"
                className="inline-flex min-h-10 items-center text-xs font-semibold text-slate-600 hover:text-red-600 hover:underline"
              />
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 lg:hidden">
            <a
              href="#course-syllabus-heading"
              className="inline-flex min-h-10 items-center rounded-lg border border-brand-200 bg-brand-50 px-3.5 text-xs font-semibold text-brand-800"
            >
              Course syllabus ({items.length}) &darr;
            </a>
          </div>

          <div className="mt-4 grid items-start gap-6 lg:mt-6 lg:grid-cols-[2fr_1fr]">
            <section
              aria-labelledby="course-overview-heading"
              className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6"
            >
              <h2
                id="course-overview-heading"
                className="text-lg font-semibold text-slate-900"
              >
                About this course
              </h2>

              <p className="mt-3 whitespace-pre-wrap break-words text-base leading-7 text-slate-600">
                {course.description || "No description available yet."}
              </p>

              {hasLessonProgress &&
                !(enrollmentStatus === "COMPLETED" && lessonProgressPct === 100) && (
                <div className="mt-5 rounded-xl border border-brand-200/80 bg-brand-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-slate-900">
                      Lesson progress
                    </span>
                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="font-semibold text-brand-800">
                        {completedLessons} of {lessonCount}{" "}
                        {lessonCount === 1 ? "lesson" : "lessons"} completed
                      </span>
                      <span className="rounded-full border border-brand-200 bg-white px-2.5 py-0.5 text-xs font-bold text-brand-700">
                        {lessonProgressPct}%
                      </span>
                    </div>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Lesson progress"
                    aria-valuenow={completedLessons}
                    aria-valuemin={0}
                    aria-valuemax={lessonCount}
                    className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-brand-100"
                  >
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all"
                      style={{ width: `${lessonProgressPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    Published lessons marked complete. Required practices are checked separately.
                  </p>
                </div>
              )}

              <dl className="mt-5 grid grid-cols-3 divide-x divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/80 text-center sm:text-left">
                {[
                  { label: "Chapters", value: sections.length },
                  { label: "Published lessons", value: lessonCount },
                  { label: "Practice activities", value: practiceCount },
                ].map((fact) => (
                  <div key={fact.label} className="px-3 py-3 sm:px-4">
                    <dt className="text-[11px] font-medium leading-4 text-slate-500 sm:text-xs">
                      {fact.label}
                    </dt>
                    <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums text-slate-900">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>

              {course.prerequisites && course.prerequisites.length > 0 && (
                <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Prerequisites
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Complete these courses before enrolling.
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {course.prerequisites.map((prerequisite) => (
                      <li
                        key={prerequisite.id}
                        className="flex flex-wrap items-center gap-2 text-sm"
                      >
                        <Link
                          to={`/courses/${prerequisite.id}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {prerequisite.title}
                        </Link>
                        <span
                          className={
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold " +
                            (prerequisite.completed
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-white text-slate-600 ring-1 ring-slate-200")
                          }
                        >
                          {prerequisite.completed ? "Completed" : "Not completed"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <CourseEnrollmentPanel
                courseId={course.id}
                enrollmentOpen={course.enrollmentOpen}
                accessToken={accessToken}
                completedLessonSummary={
                  lessonCount > 0
                    ? `${completedLessons} of ${lessonCount} published ${lessonCount === 1 ? "lesson" : "lessons"} completed`
                    : undefined
                }
                onStatusChange={setEnrollmentStatus}
              />
            </section>

            <aside
              aria-labelledby="course-syllabus-heading"
              className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2
                id="course-syllabus-heading"
                className="scroll-mt-20 text-lg font-semibold text-slate-900"
              >
                Course syllabus
              </h2>

              <div className="mt-4 space-y-3">
                {sections.map((section, index) => {
                  const sectionItems = items.filter(
                    (item) => item.sectionId === section.id,
                  );

                  return (
                    <details
                      key={section.id}
                      open={resolvedOpenSectionIds.includes(section.id)}
                      className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors open:border-brand-200 open:shadow-sm"
                    >
                      <summary
                        onClick={(event) =>
                          handleToggleSection(event, section.id)
                        }
                        className="flex cursor-pointer list-none items-center justify-between gap-3 bg-slate-50/90 p-4 text-slate-700 transition-colors hover:bg-slate-100 group-open:bg-brand-50/70 group-open:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden"
                      >
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-semibold leading-6">
                            {index + 1}. {section.title}
                          </span>

                          <span className="mt-1 block text-xs text-slate-500 group-open:text-brand-800/80">
                            {sectionItems.length}{" "}
                            {sectionItems.length === 1
                              ? "learning item"
                              : "learning items"}
                          </span>
                        </span>

                        <span
                          aria-hidden="true"
                          className="mr-1 h-2 w-2 shrink-0 rotate-45 border-b-2 border-r-2 border-slate-400 transition-transform duration-200 group-open:rotate-[225deg] group-open:border-brand-600 motion-reduce:transition-none"
                        />
                      </summary>

                      <div className="border-t border-slate-200 group-open:border-brand-100">
                        <SyllabusItems items={sectionItems} />
                      </div>
                    </details>
                  );
                })}

                {otherItems.length > 0 && (
                  <section className="overflow-hidden rounded-lg border border-slate-200">
                    <h3 className="bg-slate-50 p-3 text-sm font-medium text-slate-700">
                      {sections.length > 0
                        ? "Other course content"
                        : "Course content"}
                    </h3>

                    <SyllabusItems items={otherItems} />
                  </section>
                )}

                {sections.length === 0 && items.length === 0 && (
                  <p className="text-sm leading-6 text-slate-500">
                    No published content available yet.
                  </p>
                )}
              </div>
            </aside>
          </div>

          <div id="discussion" className="mt-6 scroll-mt-20">
            <DiscussionBoard
              courseId={course.id}
              selectedThreadId={threadId}
              onSelectThread={selectThread}
            />
          </div>
        </>
      ) : null}
    </main>
    </div>
  );
}
