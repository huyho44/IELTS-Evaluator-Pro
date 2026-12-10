import { Link } from "react-router-dom";
import readingCover from "../../assets/course-covers/reading-cover.svg";
import writingCover from "../../assets/course-covers/writing-cover.svg";
import listeningCover from "../../assets/course-covers/listening-cover.svg";
import speakingCover from "../../assets/course-covers/speaking-cover.svg";
import generalCover from "../../assets/course-covers/general-cover.svg";
import type { Course } from "./course";
import type { EnrollmentStatus } from "./enrollmentsApi";

type SkillVisual = {
  label: string;
  badgeClass: string;
  skill: "listening" | "reading" | "writing" | "speaking" | "general";
};

// Every course shows the cover of the skill detected from its title.
const SKILL_COVERS: Record<SkillVisual["skill"], string> = {
  reading: readingCover,
  writing: writingCover,
  listening: listeningCover,
  speaking: speakingCover,
  general: generalCover,
};

function resolveSkillVisual(course: Course): SkillVisual {
  const title = course.title.toLowerCase();
  const isReading = /\breading\b/.test(title);
  const isListening = /\blistening\b/.test(title);
  if (isListening && !isReading) {
    return {
      label: "Listening",
      badgeClass: "border-teal-200 bg-white text-teal-800",
      skill: "listening",
    };
  }
  if (isReading && !isListening) {
    return {
      label: "Reading",
      badgeClass: "border-sky-200 bg-white text-sky-800",
      skill: "reading",
    };
  }
  if (/\bwriting\b/.test(title) || course.category?.startsWith("Writing Task")) {
    return {
      label: "Writing",
      badgeClass: "border-violet-200 bg-white text-violet-800",
      skill: "writing",
    };
  }
  if (/\bspeaking\b/.test(title)) {
    return {
      label: "Speaking",
      badgeClass: "border-amber-200 bg-white text-amber-800",
      skill: "speaking",
    };
  }
  return {
    label:
      (isReading && isListening) || course.category === "Reading & Listening"
        ? "Reading & Listening"
        : "IELTS Course",
    badgeClass: "border-slate-200 bg-white text-slate-700",
    skill: "general",
  };
}

type CourseCardProps = {
  course: Course;
  enrollmentStatus?: EnrollmentStatus | null;
};

export default function CourseCard({
  course,
  enrollmentStatus = null,
}: CourseCardProps) {
  const skillVisual = resolveSkillVisual(course);
  const isEnrolled = enrollmentStatus === "ACTIVE";
  const isCompleted = enrollmentStatus === "COMPLETED";

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="relative h-40 overflow-hidden border-b border-slate-100 bg-slate-50">
        <img
          src={SKILL_COVERS[skillVisual.skill]}
          alt=""
          className="h-full w-full object-cover"
        />
        <span
          className={`absolute left-4 top-4 inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold shadow-sm ${skillVisual.badgeClass}`}
        >
          {skillVisual.label}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap gap-2">
          {isEnrolled && (
            <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800">
              Enrolled
            </span>
          )}
          {isCompleted && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              Completed
            </span>
          )}
          {enrollmentStatus === "LEFT" && (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
              Previously enrolled
            </span>
          )}
          {course.category !== null && (
            <span className="rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
              {course.category}
            </span>
          )}
          <span
            className={
              "rounded-full px-2.5 py-1 text-xs font-semibold " +
              (course.enrollmentOpen
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-600")
            }
          >
            {course.enrollmentOpen ? "Open for enrollment" : "Enrollment closed"}
          </span>
        </div>

        <h2 className="break-words text-lg font-bold leading-snug text-slate-900">
          {course.title}
        </h2>

        <p className="line-clamp-3 text-sm leading-6 text-slate-500">
          {course.description}
        </p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>By {course.instructorName}</span>
          {course.learningItemCount !== undefined && (
            <span>
              · {course.learningItemCount}{" "}
              {course.learningItemCount === 1
                ? "learning item"
                : "learning items"}
            </span>
          )}
        </div>

        <div className="mt-auto pt-3">
          <Link
            to={`/courses/${course.id}`}
            className={
              isEnrolled
                ? "inline-flex min-h-10 w-full items-center justify-center rounded-[10px] bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                : isCompleted
                  ? "inline-flex min-h-10 w-full items-center justify-center rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                  : "inline-flex min-h-10 w-full items-center justify-center rounded-[10px] border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 transition-colors hover:border-brand-600 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            }
          >
            {isEnrolled
              ? "Open course"
              : isCompleted
                ? "Review course"
                : "View course"}
          </Link>
        </div>
      </div>
    </article>
  );
}
