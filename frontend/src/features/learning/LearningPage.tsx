import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSession } from "../auth/session";
import { StudentApiError } from "../../lib/api/studentRequest";
import {
  describeSkill,
  getLearningRecommendations,
  getSkillProfile,
  recommendedLessonPath,
  startRecommendedAttempt,
  type Recommendation,
  type RecommendationRun,
  type SkillProfile,
} from "./learningApi";
import LearningOverviewPanel from "./LearningOverviewPanel";

const REASON_BADGES: Record<string, { label: string; className: string }> = {
  DIAGNOSTIC: {
    label: "Explore a skill",
    className: "bg-indigo-50 text-indigo-800",
  },
  REINFORCEMENT: {
    label: "Reinforce a skill",
    className: "bg-emerald-50 text-emerald-700",
  },
};

const DEFAULT_REASON_BADGE = {
  label: "Focused practice",
  className: "bg-brand-50 text-brand-800",
};

const SKILL_CARD_THEMES: Record<string, { card: string; badge: string }> = {
  "Needs focused practice": {
    card: "border-slate-200 bg-white",
    badge: "bg-amber-100 text-amber-800",
  },
  "Usually demonstrated": {
    card: "border-slate-200 bg-white",
    badge: "bg-emerald-100 text-emerald-700",
  },
  Developing: {
    card: "border-slate-200 bg-white",
    badge: "bg-brand-100 text-brand-800",
  },
};

type Props = { accessToken?: string | null; onSessionExpired?: () => void };

export default function LearningPage(props: Props) {
  const { requestToken, session } = useSession();
  return (
    <LearningContent
      key={session?.user.id ?? "guest"}
      accessToken={props.accessToken ?? requestToken ?? ""}
      onSessionExpired={props.onSessionExpired}
    />
  );
}

function LearningContent({
  accessToken,
  onSessionExpired,
}: {
  accessToken: string;
  onSessionExpired?: () => void;
}) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<SkillProfile | null>(null);
  const [recommendations, setRecommendations] =
    useState<RecommendationRun | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [skillEvidenceTab, setSkillEvidenceTab] = useState<
    "observed" | "unobserved" | null
  >(null);
  const action = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [skills, suggestions] = await Promise.all([
          getSkillProfile(accessToken, controller.signal),
          getLearningRecommendations(accessToken, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setProfile(skills);
        setRecommendations(suggestions);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load your learning profile.",
        );
        if (cause instanceof StudentApiError && cause.status === 401)
          onSessionExpired?.();
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [accessToken, onSessionExpired, reloadKey]);

  async function open(item: Recommendation) {
    if (action.current) return;
    const lesson = recommendedLessonPath(item);
    if (lesson) {
      navigate(lesson);
      return;
    }
    action.current = true;
    setOpening(item.id);
    setError("");
    try {
      const attempt = await startRecommendedAttempt(item, accessToken);
      if (mounted.current)
        navigate(`/attempts/${encodeURIComponent(attempt.id)}`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to open this suggested practice.",
      );
      if (cause instanceof StudentApiError && cause.status === 401)
        onSessionExpired?.();
    } finally {
      action.current = false;
      setOpening("");
    }
  }

  const hasSuggestedPractice =
    recommendations?.recommendedActivities.some(
      (item) => item.learningItem.kind === "PRACTICE",
    ) ?? false;

  const observedSkills =
    profile?.skills.filter(
      (skill) => describeSkill(skill) !== "Not observed yet",
    ) ?? [];
  const unobservedSkills =
    profile?.skills.filter(
      (skill) => describeSkill(skill) === "Not observed yet",
    ) ?? [];

  return (
    <div className="student-surface-catalog min-h-[calc(100vh-4rem)]">
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <header className="flex flex-col gap-3 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
              My Learning
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
              Continue your courses or practice recommended skills.
            </p>
          </div>
          <button
            type="button"
            disabled={loading || !!opening}
            onClick={() => setReloadKey((value) => value + 1)}
            className="ui-btn-secondary shrink-0"
          >
            {loading ? "Updating..." : "Refresh"}
          </button>
        </header>

        <LearningOverviewPanel accessToken={accessToken} reloadKey={reloadKey} />

        <nav
          aria-label="Quick student links"
          className="flex flex-wrap items-center gap-2 lg:hidden"
        >
          <Link
            to="/courses"
            className="ui-btn-secondary"
          >
            Courses
          </Link>
          <Link
            to="/practice-history"
            className="ui-btn-secondary"
          >
            My Practice Attempts
          </Link>
        </nav>

      {error && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{error}</p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={loading || !!opening}
              onClick={() => setReloadKey((value) => value + 1)}
              className="font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700"
            >
              Try again
            </button>
            <Link
              to="/practice-history"
              className="font-medium underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700"
            >
              Check your practice history
            </Link>
          </div>
        </div>
      )}

      {loading && (
        <p
          role="status"
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500"
        >
          Loading your skills and suggested activities...
        </p>
      )}

      {recommendations && (
        <section
          aria-labelledby="suggested-activities-heading"
          className="space-y-4"
        >
          <div className="space-y-1">
            <h2
              id="suggested-activities-heading"
              className="text-lg font-bold text-slate-900"
            >
              Suggested next activities
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Based on your confirmed learning evidence and available course
              activities.
            </p>
          </div>

          {hasSuggestedPractice && (
            <p className="rounded-xl border border-brand-200 bg-brand-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-brand-900">
              Starting a suggested practice uses an available attempt and begins
              its time limit. An existing in-progress attempt for that version
              will resume.
            </p>
          )}

          {!recommendations.recommendedActivities.length ? (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              No suitable activity is available right now. Browse your enrolled
              courses or ask your instructor about the next practice.
            </p>
          ) : (
            <div
              className={
                recommendations.recommendedActivities.length === 1
                  ? "grid gap-4"
                  : "grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3"
              }
            >
              {recommendations.recommendedActivities.map((item) => {
                const badge =
                  REASON_BADGES[item.reasonCode] ?? DEFAULT_REASON_BADGE;
                const isLesson = item.learningItem.kind === "LESSON";
                return (
                  <article
                    key={item.id}
                    className="ui-card flex flex-col p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {isLesson ? "Lesson" : "Practice"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold leading-snug text-slate-900 sm:text-lg">
                      {item.learningItem.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {item.reasonText}
                    </p>
                    <div className="mt-auto pt-4">
                      <button
                        type="button"
                        disabled={!!opening || loading}
                        onClick={() => void open(item)}
                        className={
                          isLesson
                            ? "ui-btn-secondary w-full"
                            : "ui-btn-primary w-full"
                        }
                      >
                        {opening === item.id
                          ? "Opening..."
                          : isLesson
                            ? "Open lesson"
                            : "Start suggested practice"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {profile && (
        <section
          aria-labelledby="skill-evidence-heading"
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:p-6"
        >
          <div className="space-y-1">
            <h2
              id="skill-evidence-heading"
              className="text-lg font-bold text-slate-900"
            >
              Your skill evidence
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Only accepted, published assessments update these observations.
              They describe the evidence so far and are not an IELTS band
              prediction.
            </p>
          </div>

          {!profile.skills.length ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              Your instructor has not published any skills yet.
            </p>
          ) : (
            (() => {
              const activeSkillTab =
                skillEvidenceTab ??
                (observedSkills.length > 0 ? "observed" : "unobserved");
              return (
                <div className="space-y-4">
                  <div
                    className="inline-flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1"
                    role="tablist"
                    aria-label="Skill evidence filter"
                  >
                    {(
                      [
                        {
                          id: "observed",
                          label: `Observed skills (${observedSkills.length})`,
                        },
                        {
                          id: "unobserved",
                          label: `Not observed yet (${unobservedSkills.length})`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeSkillTab === tab.id}
                        onClick={() => setSkillEvidenceTab(tab.id)}
                        className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-semibold tabular-nums transition ${
                          activeSkillTab === tab.id
                            ? "bg-brand-600 text-white shadow-2xs"
                            : "text-slate-600 hover:bg-white hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {activeSkillTab === "observed" ? (
                    observedSkills.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {observedSkills.map((skill) => {
                          const statusLabel = describeSkill(skill);
                          const theme = SKILL_CARD_THEMES[statusLabel] ?? {
                            card: "border-slate-200 bg-white",
                            badge: "bg-slate-100 text-slate-600",
                          };
                          return (
                            <article
                              key={skill.skillId}
                              className={`flex flex-col items-start gap-2 rounded-xl border p-4 ${theme.card}`}
                            >
                              <div className="flex w-full items-start justify-between gap-2">
                                <h3 className="text-sm font-semibold text-slate-900">
                                  {skill.name}
                                </h3>
                              </div>
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${theme.badge}`}
                              >
                                {statusLabel}
                              </span>
                              <p className="text-xs leading-relaxed text-slate-600">
                                Based on {skill.evidenceCount} confirmed
                                learning{" "}
                                {skill.evidenceCount === 1
                                  ? "opportunity"
                                  : "opportunities"}
                                .
                                {skill.observationStatus === "INSUFFICIENT" &&
                                  " More observations are needed before drawing a stable conclusion."}
                              </p>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
                        No confirmed observations recorded yet. Complete a practice or graded activity to start building skill evidence.
                      </p>
                    )
                  ) : unobservedSkills.length > 0 ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-slate-600">
                        Complete a diagnostic activity or receive confirmed
                        instructor feedback to build evidence for these skills.
                      </p>
                      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {unobservedSkills.map((skill) => (
                          <li
                            key={skill.skillId}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                          >
                            <span className="font-medium text-slate-900">
                              {skill.name}
                            </span>
                            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              No evidence yet
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 text-sm text-emerald-900">
                      Every published skill has at least one recorded observation.
                    </p>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}
      </main>
    </div>
  );
}
