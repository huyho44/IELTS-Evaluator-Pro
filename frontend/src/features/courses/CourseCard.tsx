import { Link } from "react-router-dom";
import readingDemoCover from "../../assets/course-covers/reading-demo-cover.svg";
import writingDemoCover from "../../assets/course-covers/writing-demo-cover.svg";
import type { Course } from "./course";
import type { EnrollmentStatus } from "./enrollmentsApi";

const DEMO_COURSE_COVERS: Record<string, string> = {
  "26102026-0000-4000-8000-000000000001": readingDemoCover,
  "30102026-0000-4000-8000-000000000001": writingDemoCover,
};

const DEMO_TITLE_COVERS: Record<string, string> = {
  "[Demo] IELTS Reading Foundations": readingDemoCover,
  "[Demo] Writing Clinic: evidence to transfer": writingDemoCover,
};

type SkillVisual = {
  label: string;
  bgClass: string;
  badgeClass: string;
  iconBgClass: string;
  icon: "listening" | "reading" | "writing" | "speaking" | "general";
};

function resolveDemoCover(course: Course): string | null {
  return (
    DEMO_COURSE_COVERS[course.id] ??
    DEMO_TITLE_COVERS[course.title] ??
    null
  );
}

function resolveSkillVisual(course: Course): SkillVisual {
  const title = course.title.toLowerCase();
  const isReading = /\breading\b/.test(title);
  const isListening = /\blistening\b/.test(title);
  if (isListening && !isReading) {
    return {
      label: "Listening",
      bgClass: "bg-teal-50/75",
      badgeClass: "border-teal-200 bg-white text-teal-800",
      iconBgClass: "bg-teal-100/80 text-teal-700",
      icon: "listening",
    };
  }
  if (isReading && !isListening) {
    return {
      label: "Reading",
      bgClass: "bg-sky-50/75",
      badgeClass: "border-sky-200 bg-white text-sky-800",
      iconBgClass: "bg-sky-100/80 text-sky-700",
      icon: "reading",
    };
  }
  if (/\bwriting\b/.test(title) || course.category?.startsWith("Writing Task")) {
    return {
      label: "Writing",
      bgClass: "bg-violet-50/75",
      badgeClass: "border-violet-200 bg-white text-violet-800",
      iconBgClass: "bg-violet-100/80 text-violet-700",
      icon: "writing",
    };
  }
  if (/\bspeaking\b/.test(title)) {
    return {
      label: "Speaking",
      bgClass: "bg-amber-50/75",
      badgeClass: "border-amber-200 bg-white text-amber-800",
      iconBgClass: "bg-amber-100/80 text-amber-700",
      icon: "speaking",
    };
  }
  return {
    label:
      (isReading && isListening) || course.category === "Reading & Listening"
        ? "Reading & Listening"
        : "IELTS Course",
    bgClass: "bg-slate-100/75",
    badgeClass: "border-slate-200 bg-white text-slate-700",
    iconBgClass: "bg-white text-slate-700 ring-1 ring-slate-200",
    icon: "general",
  };
}

function SkillPlateIcon({ kind }: { kind: SkillVisual["icon"] }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (kind === "listening") {
    return (
      <svg {...common}>
        <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
      </svg>
    );
  }
  if (kind === "reading") {
    return (
      <svg {...common}>
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </svg>
    );
  }
  if (kind === "writing") {
    return (
      <svg {...common}>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  if (kind === "speaking") {
    return (
      <svg {...common}>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c3 3 9 3 12 0v-5" />
    </svg>
  );
}

type CourseCardProps = {
  course: Course;
  enrollmentStatus?: EnrollmentStatus | null;
};

export default function CourseCard({
  course,
  enrollmentStatus = null,
}: CourseCardProps) {
  const coverSrc = resolveDemoCover(course);
  const skillVisual = resolveSkillVisual(course);
  const isEnrolled = enrollmentStatus === "ACTIVE";
  const isCompleted = enrollmentStatus === "COMPLETED";

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      {coverSrc ? (
        <div className="relative h-40 overflow-hidden border-b border-slate-100 bg-slate-50">
          <img
            src={coverSrc}
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
      ) : (
        <div
          className={`flex h-40 items-center justify-between border-b border-slate-100 px-6 ${skillVisual.bgClass}`}
        >
          <div className="flex items-center gap-3.5">
            <span
              className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${skillVisual.iconBgClass}`}
            >
              <SkillPlateIcon kind={skillVisual.icon} />
            </span>
            <div>
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${skillVisual.badgeClass}`}
              >
                {skillVisual.label}
              </span>
            </div>
          </div>
        </div>
      )}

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
