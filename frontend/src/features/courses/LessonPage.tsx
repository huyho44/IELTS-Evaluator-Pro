import CompletionBadge from "./CompletionBadge";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import DiscussionBoard from "../discussions/DiscussionBoard";
import ReportButton from "../moderation/ReportButton";
import {
  recordLessonVisit,
  savedScrollRatio,
  scrollRatio,
} from "../learning/overviewApi";
import { getCourseDetail, type CourseDetail } from "./courseDetailApi";
import {
  completeLesson,
  getLesson,
  LessonApiError,
  type LessonDetail,
  type LessonMaterial,
} from "./lessonsApi";
import { youtubeEmbedUrl } from "./videoEmbed";

type LessonPageProps = {
  accessToken?: string | null;
  onSessionExpired?: () => void;
};

type LessonContentProps = {
  courseId: string;
  lessonId: string;
  accessToken: string | null;
  onSessionExpired?: () => void;
};

function MaterialContent({ material }: { material: LessonMaterial }) {
  if (material.kind === "TEXT") {
    return (
      <div className="max-w-3xl whitespace-pre-wrap break-words text-base leading-8 text-slate-700">
        {material.contentText || "No content available."}
      </div>
    );
  }

  if (material.kind === "URL" && material.externalUrl) {
    let safeUrl: URL | null = null;

    try {
      const parsed = new URL(material.externalUrl);

      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        safeUrl = parsed;
      }
    } catch {
      // Invalid links are displayed as unavailable.
    }

    if (!safeUrl) {
      return (
        <p className="text-sm text-slate-500">
          This resource link is unavailable.
        </p>
      );
    }

    const embedUrl = youtubeEmbedUrl(safeUrl.href);
    if (embedUrl) {
      return (
        <figure className="max-w-3xl space-y-2">
          <div className="aspect-video overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
            <iframe
              src={embedUrl}
              title="Lesson video"
              loading="lazy"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
          <figcaption className="text-xs text-slate-500">
            Video not playing?{" "}
            <a
              href={safeUrl.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-700 hover:underline"
            >
              Open on YouTube ↗
            </a>
          </figcaption>
        </figure>
      );
    }

    const host = safeUrl.hostname.toLowerCase();
    const path = safeUrl.pathname.toLowerCase();
    const isVideo =
      [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
        "vimeo.com",
        "player.vimeo.com",
        "loom.com",
        "www.loom.com",
      ].includes(host) || /\.(mp4|webm|mov)$/i.test(path);

    return (
      <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
            {isVideo ? (
              <>
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
                Video resource
              </>
            ) : (
              "External learning resource"
            )}
          </span>
          <p className="truncate text-sm font-medium text-slate-900">
            {safeUrl.hostname}
          </p>
          <p className="truncate text-xs text-slate-500">{safeUrl.href}</p>
        </div>
        <a
          href={safeUrl.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          {isVideo ? "Open video ↗" : "Open learning resource ↗"}
        </a>
      </div>
    );
  }

  return (
    <p className="text-sm text-slate-500">
      This attachment is currently unavailable.
    </p>
  );
}

function LessonContent({
  courseId,
  lessonId,
  accessToken,
  onSessionExpired,
}: LessonContentProps) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(accessToken));
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [completionSaved, setCompletionSaved] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const token = accessToken;
    const controller = new AbortController();

    async function loadLesson() {
      setLoading(true);
      setError("");

      try {
        const [courseData, lessonData] = await Promise.all([
          getCourseDetail(courseId, controller.signal, token),
          getLesson(courseId, lessonId, token, controller.signal),
        ]);

        if (!controller.signal.aborted) {
          setCourse(courseData);
          setLesson(lessonData);
          setCompletionSaved(lessonData.progress.status === "COMPLETED");
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          if (cause instanceof LessonApiError && cause.status === 401) {
            onSessionExpired?.();
          }

          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load this lesson.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadLesson();

    return () => controller.abort();
  }, [courseId, lessonId, accessToken, reloadKey, onSessionExpired]);

  // A6: record the visit, restore the reading position of an unfinished
  // lesson, and save the position when the learner leaves the page.
  const loadedLessonId = lesson?.id;
  const savedRatio = lesson ? savedScrollRatio(lesson.progress) : null;
  useEffect(() => {
    if (!loadedLessonId || !accessToken) return;
    const token = accessToken;
    const scrollable = () =>
      document.documentElement.scrollHeight - window.innerHeight;
    void recordLessonVisit(courseId, loadedLessonId, token).catch(() => {});
    if (savedRatio !== null)
      requestAnimationFrame(() =>
        window.scrollTo({ top: savedRatio * scrollable() }),
      );
    const save = () =>
      void recordLessonVisit(
        courseId,
        loadedLessonId,
        token,
        scrollRatio(window.scrollY, scrollable()),
      ).catch(() => {});
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      save();
    };
    // savedRatio is read once when the lesson loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, loadedLessonId, accessToken]);

  async function handleComplete() {
    if (!accessToken || saving || completionSaved || !lesson) {
      return;
    }

    setSaving(true);
    setCompletionError("");

    try {
      const progress = await completeLesson(courseId, lessonId, accessToken);

      if (mounted.current) {
        setCompletionSaved(true);
        setJustSaved(true);
        setCourse((previous) =>
          previous
            ? {
                ...previous,
                learningItems: previous.learningItems.map((item) =>
                  item.id === lessonId ? { ...item, progress } : item,
                ),
              }
            : previous,
        );
      }
    } catch (cause) {
      if (mounted.current) {
        if (cause instanceof LessonApiError && cause.status === 401) {
          onSessionExpired?.();
        }

        setCompletionError(
          cause instanceof Error
            ? cause.message
            : "Unable to save lesson completion.",
        );
      }
    } finally {
      if (mounted.current) {
        setSaving(false);
      }
    }
  }

  const lessons = [...(course?.learningItems ?? [])]
    .filter((item) => item.kind === "LESSON")
    .sort((a, b) => {
      const sections = [...(course?.sections ?? [])].sort(
        (first, second) => first.position - second.position,
      );

      function sectionOrder(sectionId: string | null) {
        const index = sections.findIndex((section) => section.id === sectionId);

        return index === -1 ? sections.length : index;
      }

      return (
        sectionOrder(a.sectionId) - sectionOrder(b.sectionId) ||
        a.position - b.position
      );
    });

  const currentIndex = lessons.findIndex((item) => item.id === lessonId);
  const previousLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null;
  const nextLesson = currentIndex >= 0 ? lessons[currentIndex + 1] : null;

  return (
    <div className="student-surface-lesson min-h-[calc(100vh-4rem)]">
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <Link
          to={`/courses/${courseId}`}
          className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-600 hover:underline"
        >
          ← Back to course overview
        </Link>

        {!accessToken ? (
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-8">
            <h1 className="text-xl font-bold">Sign in to access this lesson</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Lesson content is available according to your course enrollment.
            </p>
          </section>
        ) : loading ? (
          <p
            role="status"
            className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-slate-500"
          >
            Loading lesson...
          </p>
        ) : error ? (
          <section className="mt-6 rounded-xl border border-red-200 bg-white p-8">
            <h1 className="text-xl font-bold">Unable to open this lesson</h1>
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Try again
            </button>
          </section>
        ) : lesson && course ? (
          <>
            <header className="mt-3">
              <h1 className="break-words text-2xl font-bold text-slate-900 sm:text-[28px]">
                {lesson.learningItem.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                <span>
                  {course.title} · By {course.creator.displayName}
                </span>
                <ReportButton
                  targetType="LEARNING_ITEM"
                  targetId={lessonId}
                  label="Report this lesson"
                  className="inline-flex min-h-10 items-center text-xs font-semibold text-slate-600 hover:text-red-600 hover:underline"
                />
              </div>
            </header>

            <div className="mt-4 flex flex-wrap gap-2 lg:hidden">
              <a
                href="#course-lessons-sidebar"
                className="inline-flex min-h-10 items-center rounded-lg border border-brand-200 bg-brand-50 px-3.5 text-xs font-semibold text-brand-800"
              >
                Course lessons ({lessons.length}) &darr;
              </a>
            </div>

            <div className="mt-4 grid items-start gap-6 lg:mt-6 lg:grid-cols-[2fr_1fr]">
              <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
                {lesson.summary && (
                  <p className="mb-6 border-b border-slate-100 pb-5 text-base leading-7 text-slate-600">
                    {lesson.summary}
                  </p>
                )}

                <div className="max-w-[68ch] space-y-6">
                  {lesson.lessonMaterials.length === 0 ? (
                    <p className="text-sm text-slate-600">
                      No learning materials available yet.
                    </p>
                  ) : (
                    [...lesson.lessonMaterials]
                      .sort((a, b) => a.position - b.position)
                      .map((material) => (
                        <MaterialContent
                          key={material.id}
                          material={material}
                        />
                      ))
                  )}
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
                  {completionSaved ? (
                    <CompletionBadge />
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleComplete()}
                      className="ui-btn-primary"
                    >
                      {saving ? "Saving..." : "Mark complete"}
                    </button>
                  )}

                  {justSaved && (
                    <p
                      role="status"
                      className="order-last basis-full text-sm text-emerald-700"
                    >
                      Your lesson completion has been saved.
                    </p>
                  )}

                  {completionError && (
                    <p
                      role="alert"
                      className="order-last basis-full text-sm text-red-700"
                    >
                      {completionError}
                    </p>
                  )}

                  <nav
                    aria-label="Lesson navigation"
                    className="flex flex-wrap gap-3"
                  >
                    {previousLesson && (
                      <Link
                        to={`/courses/${courseId}/lessons/${previousLesson.id}`}
                        className="ui-btn-secondary"
                      >
                        ← Previous lesson
                      </Link>
                    )}

                    {nextLesson && (
                      <Link
                        to={`/courses/${courseId}/lessons/${nextLesson.id}`}
                        className="ml-auto inline-flex min-h-10 items-center rounded-lg border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100"
                      >
                        Next lesson →
                      </Link>
                    )}
                  </nav>
                </div>
              </section>

              <aside
                id="course-lessons-sidebar"
                className="min-w-0 scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
              >
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Course lessons
                  </h2>
                  <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                    {lessons.length} published{" "}
                    {lessons.length === 1 ? "lesson" : "lessons"}
                  </p>
                </div>

                <nav aria-label="Course lessons" className="divide-y divide-slate-100">
                  {lessons.map((item, index) => (
                    <Link
                      key={item.id}
                      to={`/courses/${courseId}/lessons/${item.id}`}
                      aria-current={item.id === lessonId ? "page" : undefined}
                      className={
                        "flex min-h-11 flex-col justify-center break-words px-5 py-3 text-sm leading-6 no-underline transition-colors " +
                        (item.id === lessonId
                          ? "border-l-2 border-l-brand-600 bg-brand-50/70 font-semibold text-brand-900"
                          : "text-slate-700 hover:bg-slate-50")
                      }
                    >
                      <span className="block">
                        {index + 1}. {item.title}
                      </span>
                      {item.progress?.status === "COMPLETED" && (
                        <span className="mt-1.5 block">
                          <CompletionBadge />
                        </span>
                      )}
                    </Link>
                  ))}
                </nav>
              </aside>
            </div>

            <div id="lesson-questions" className="mt-6 scroll-mt-20">
              <DiscussionBoard
                courseId={courseId}
                contextItemId={lessonId}
                heading="Questions about this lesson"
                description="Lesson Q&A. Course-wide threads are on the course page."
              />
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default function LessonPage({
  accessToken = null,
  onSessionExpired,
}: LessonPageProps) {
  const { courseId, lessonId } = useParams();

  if (!courseId || !lessonId) {
    return <p className="p-8">The lesson link is invalid.</p>;
  }

  return (
    <LessonContent
      key={JSON.stringify([courseId, lessonId, accessToken])}
      courseId={courseId}
      lessonId={lessonId}
      accessToken={accessToken}
      onSessionExpired={onSessionExpired}
    />
  );
}
