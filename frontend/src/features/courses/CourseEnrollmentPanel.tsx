import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useSession } from "../auth/session";
import {
  EnrollmentApiError,
  enrollInCourse,
  getMyEnrollments,
  checkCourseCompletion,
  leaveCourse,
  type EnrollmentStatus,
} from "./enrollmentsApi";

type CourseEnrollmentPanelProps = {
  courseId: string;
  enrollmentOpen: boolean;
  accessToken: string | null;
  completedLessonSummary?: string;
  onStatusChange?: (status: EnrollmentStatus | null) => void;
};

type PanelProps = CourseEnrollmentPanelProps;

function EnrollmentPanel({
  courseId,
  enrollmentOpen,
  accessToken,
  completedLessonSummary,
  onStatusChange,
}: PanelProps) {
  const { session } = useSession();
  const [status, setStatus] = useState<EnrollmentStatus | null>(null);
  const [loading, setLoading] = useState(Boolean(accessToken));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const mounted = useRef(false);
  const completionInFlight = useRef(false);
  const [checkingCompletion, setCheckingCompletion] = useState(false);
  const [completionMessage, setCompletionMessage] = useState("");
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveMessage, setLeaveMessage] = useState("");
  const onStatusChangeRef = useRef(onStatusChange);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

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

    const controller = new AbortController();

    async function loadEnrollment() {
      setLoading(true);
      setError("");
      setSessionExpired(false);

      try {
        const enrollments = await getMyEnrollments(
          accessToken!,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          const enrollment = enrollments.find(
            (item) => item.courseId === courseId,
          );

          const nextStatus = enrollment?.status ?? null;
          setStatus(nextStatus);
          onStatusChangeRef.current?.(nextStatus);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to check your enrollment.",
          );

          setSessionExpired(
            cause instanceof EnrollmentApiError && cause.status === 401,
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadEnrollment();

    return () => controller.abort();
  }, [courseId, accessToken, reloadKey]);

  async function handleEnroll() {
    if (
      !accessToken ||
      loading ||
      submitting ||
      !enrollmentOpen ||
      status !== null ||
      error
    ) {
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const enrollment = await enrollInCourse(courseId, accessToken);

      if (mounted.current) {
        setStatus(enrollment.status);
        onStatusChangeRef.current?.(enrollment.status);
      }
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to enroll. Please try again.",
        );

        setSessionExpired(
          cause instanceof EnrollmentApiError && cause.status === 401,
        );
      }
    } finally {
      if (mounted.current) {
        setSubmitting(false);
      }
    }
  }

  async function handleCompletion() {
    if (
      !accessToken ||
      status !== "ACTIVE" ||
      completionInFlight.current ||
      !session?.user.roles.includes("LEARNER")
    )
      return;
    completionInFlight.current = true;
    setCheckingCompletion(true);
    setCompletionMessage("");
    setError("");
    try {
      const result = await checkCourseCompletion(courseId, accessToken);
      if (!mounted.current) return;
      setStatus(result.status);
      onStatusChangeRef.current?.(result.status);
      setCompletionMessage(
        result.status === "COMPLETED"
          ? "Course completed. Your progress has been saved."
          : `${result.remainingItemIds.length} required learning ${result.remainingItemIds.length === 1 ? "item remains" : "items remain"}. Complete the remaining content and check again. Required practices count after their confirmed results are published.`,
      );
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to check completion.",
        );
        setSessionExpired(
          cause instanceof EnrollmentApiError && cause.status === 401,
        );
      }
    } finally {
      completionInFlight.current = false;
      if (mounted.current) setCheckingCompletion(false);
    }
  }

  async function handleLeave() {
    if (
      !accessToken ||
      status !== "ACTIVE" ||
      leaving ||
      !session?.user.roles.includes("LEARNER")
    ) {
      return;
    }
    setLeaving(true);
    setError("");
    setLeaveMessage("");
    try {
      const result = await leaveCourse(courseId, accessToken);
      if (!mounted.current) return;
      setStatus("LEFT");
      onStatusChangeRef.current?.("LEFT");
      setConfirmingLeave(false);
      setCompletionMessage("");
      setLeaveMessage(result.message);
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to leave this course. Please try again.",
        );
        setSessionExpired(
          cause instanceof EnrollmentApiError && cause.status === 401,
        );
      }
    } finally {
      if (mounted.current) setLeaving(false);
    }
  }

  let buttonText = "Enroll in Course";
  let description = "";

  if (!accessToken) {
    // Signed-out visitors see the sign-in link and no status text.
  } else if (loading) {
    buttonText = "Checking enrollment...";
    description = "Loading your enrollment information.";
  } else if (sessionExpired) {
    buttonText = "Sign-in required";
    description = "Please sign in again to continue.";
  } else if (status === "ACTIVE") {
    buttonText = "Enrolled";
    description = "You are enrolled in this course.";
  } else if (status === "COMPLETED") {
    buttonText = "Course completed";
    description = "You have completed this course.";
  } else if (status === "LEFT") {
    buttonText = "Previously enrolled";
  } else if (!enrollmentOpen) {
    buttonText = "Enrollment closed";
    description = "This course is not accepting new enrollments.";
  } else if (submitting) {
    buttonText = "Enrolling...";
    description = "Please wait while your enrollment is saved.";
  }

  const disabled =
    !accessToken ||
    loading ||
    submitting ||
    sessionExpired ||
    !enrollmentOpen ||
    status !== null ||
    Boolean(error);

  return (
    <div className="mt-6 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Course status &amp; completion
      </p>

      {!accessToken || sessionExpired ? (
        <Link
          to="/login"
          state={{ from: `/courses/${encodeURIComponent(courseId)}` }}
          className="mt-3 inline-flex rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Sign in to enroll
        </Link>
      ) : (
        status !== "ACTIVE" &&
        status !== "COMPLETED" && (
          <button
            type="button"
            onClick={() => void handleEnroll()}
            disabled={disabled}
            aria-busy={loading || submitting}
            className="mt-3 rounded-lg bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {buttonText}
          </button>
        )
      )}

      {description && (
        <div
          role="status"
          className={
            "mt-3 flex items-start gap-3 rounded-lg border p-3 text-sm leading-6 " +
            (status === "ACTIVE" || status === "COMPLETED"
              ? "border-emerald-200/80 bg-emerald-50 text-emerald-800"
              : "border-slate-200 bg-white text-slate-600")
          }
        >
          <span
            aria-hidden="true"
            className={
              "mt-2 h-2 w-2 shrink-0 rounded-full " +
              (status === "ACTIVE" || status === "COMPLETED"
                ? "bg-emerald-500"
                : "bg-brand-500")
            }
          />

          <p>
            {description}
            {status === "COMPLETED" && completedLessonSummary
              ? ` ${completedLessonSummary}.`
              : ""}
          </p>
        </div>
      )}

      {status === "ACTIVE" &&
        session?.user.roles.includes("LEARNER") &&
        !sessionExpired && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={loading || checkingCompletion || leaving}
                onClick={() => void handleCompletion()}
                className="min-h-10 rounded-lg border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-50"
              >
                {checkingCompletion
                  ? "Checking completion..."
                  : "Check course completion"}
              </button>
              {!confirmingLeave && (
                <button
                  type="button"
                  disabled={loading || checkingCompletion || leaving}
                  onClick={() => {
                    setConfirmingLeave(true);
                    setError("");
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                >
                  Leave course
                </button>
              )}
            </div>

            {confirmingLeave && (
              <div
                role="alertdialog"
                aria-label="Confirm leaving course"
                className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 text-sm text-amber-950"
              >
                <p>
                  Leave this course? Your submission history will be retained, and
                  you will need to contact the course instructor to rejoin.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={leaving}
                    onClick={() => void handleLeave()}
                    className="min-h-10 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                  >
                    {leaving ? "Leaving..." : "Confirm leave"}
                  </button>
                  <button
                    type="button"
                    disabled={leaving}
                    onClick={() => setConfirmingLeave(false)}
                    className="ui-btn-secondary min-h-10 px-3.5 py-2 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      {completionMessage && (
        <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
          {completionMessage}
        </p>
      )}
      {leaveMessage && (
        <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
          {leaveMessage}
        </p>
      )}


      {error && (
        <div className="mt-3">
          <p role="alert" className="text-sm leading-6 text-red-700">
            {error}
          </p>

          {!sessionExpired && (
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="mt-2 text-sm font-semibold text-brand-600 hover:underline"
            >
              Check enrollment again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function CourseEnrollmentPanel(
  props: CourseEnrollmentPanelProps,
) {
  return (
    <EnrollmentPanel
      key={JSON.stringify([props.courseId, props.accessToken])}
      {...props}
    />
  );
}
