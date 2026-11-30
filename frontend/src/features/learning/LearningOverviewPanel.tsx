import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getLearningOverview,
  type LearningOverview,
} from "./overviewApi";

// A6: "Continue learning", unfinished attempts, and in-progress / completed
// courses with their progress.
export default function LearningOverviewPanel({
  accessToken,
  reloadKey,
}: {
  accessToken: string;
  reloadKey: number;
}) {
  const [overview, setOverview] = useState<LearningOverview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    getLearningOverview(accessToken, controller.signal)
      .then((data) => {
        setOverview(data);
        setError("");
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load your courses.",
          );
      });
    return () => controller.abort();
  }, [accessToken, reloadKey]);

  if (error)
    return (
      <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        {error}
      </p>
    );
  if (!overview) return null;
  const { continueLearning, resumeAttempts, inProgress, completed } = overview;
  if (!continueLearning && !inProgress.length && !completed.length && !resumeAttempts.length)
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
        You are not enrolled in any course yet.{" "}
        <Link to="/courses" className="font-semibold text-brand-700 hover:underline">
          Browse courses
        </Link>
      </section>
    );

  const allCourses = [...inProgress, ...completed];

  return (
    <div className="space-y-6">
      {(continueLearning || resumeAttempts.length > 0) && (
        <section aria-labelledby="continue-learning-heading" className="space-y-3">
          <h2 id="continue-learning-heading" className="sr-only">
            Continue learning
          </h2>
          {continueLearning && (
            <div className="flex flex-col gap-4 rounded-2xl border border-brand-200/90 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Continue learning
                  </span>
                  <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                    {continueLearning.kind === "LESSON" ? "Lesson" : "Practice"}
                  </span>
                </div>
                <p className="break-words text-lg font-bold text-slate-900 sm:text-xl">
                  {continueLearning.title}
                </p>
                <p className="text-sm text-slate-600">
                  {continueLearning.courseTitle}
                </p>
              </div>
              <Link
                to={continueLearning.path}
                className="ui-btn-primary w-full shrink-0 sm:w-auto"
              >
                {continueLearning.lastAccessedAt ? "Resume" : "Start"} →
              </Link>
            </div>
          )}
          {resumeAttempts.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Unfinished attempts
                </h3>
                <span className="text-xs font-semibold tabular-nums text-amber-800">
                  {resumeAttempts.length}
                </span>
              </div>
              <ul className="mt-2.5 divide-y divide-amber-200/60">
                {resumeAttempts.slice(0, 4).map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-slate-900">
                        {attempt.title}
                      </span>
                      <span className="text-xs tabular-nums text-slate-600">
                        {attempt.courseTitle} · attempt {attempt.attemptNo}
                        {attempt.expiresAt
                          ? ` · ends ${new Date(attempt.expiresAt).toLocaleString()}`
                          : ""}
                      </span>
                    </span>
                    <Link
                      to={attempt.path}
                      className="inline-flex min-h-10 items-center rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      Resume
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      {allCourses.length > 0 && (
        <section
          aria-label="My courses"
          className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-base font-bold text-slate-900">
              My courses{" "}
              <span className="font-normal tabular-nums text-slate-500">
                ({allCourses.length})
              </span>
            </h2>
            <span className="text-xs tabular-nums text-slate-500">
              {inProgress.length} in progress · {completed.length} completed
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {allCourses.map((course) => {
              const isCompleted = course.status === "COMPLETED";
              const matchesPrimaryContinue =
                course.status === "ACTIVE" &&
                course.nextItem &&
                continueLearning &&
                course.nextItem.path === continueLearning.path;
              const actionPath =
                course.status === "ACTIVE" &&
                course.nextItem &&
                !matchesPrimaryContinue
                  ? course.nextItem.path
                  : `/courses/${course.courseId}`;
              const actionLabel =
                course.status === "ACTIVE" &&
                course.nextItem &&
                !matchesPrimaryContinue
                  ? `Continue: ${course.nextItem.title} →`
                  : "Open course →";

              return (
                <li
                  key={course.courseId}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/courses/${course.courseId}`}
                        className="min-w-0 break-words text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline"
                      >
                        {course.title}
                      </Link>
                      {isCompleted && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Completed
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <div
                          role="progressbar"
                          aria-label={`${course.title} progress`}
                          aria-valuenow={course.progress.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-slate-100 sm:w-40"
                        >
                          <div
                            className={`h-full rounded-full ${isCompleted ? "bg-emerald-500" : "bg-brand-600"}`}
                            style={{ width: `${course.progress.percent}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-700">
                          {course.progress.percent}%
                        </span>
                      </div>
                      <span className="whitespace-nowrap text-xs tabular-nums text-slate-500">
                        {course.progress.completedItems} of{" "}
                        {course.progress.totalItems} items done
                        {isCompleted && course.completedAt
                          ? ` · completed ${new Date(course.completedAt).toLocaleDateString()}`
                          : ""}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={actionPath}
                    className={`inline-flex min-h-10 max-w-full shrink-0 items-center truncate text-sm font-semibold hover:underline sm:max-w-[16rem] ${
                      matchesPrimaryContinue || isCompleted
                        ? "text-slate-600 hover:text-brand-700"
                        : "text-brand-700"
                    }`}
                  >
                    {actionLabel}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
