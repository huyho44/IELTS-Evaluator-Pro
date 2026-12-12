import { STATUS_BADGES, type AuthoringProps } from "./authoringTypes";

// Assignments of a course. Draft versions are invisible to learners and can be
// published or deleted; published versions are kept for existing attempts.
export default function AssignmentList({
  course,
  busy,
  run,
  canEdit,
}: AuthoringProps & { canEdit: boolean }) {
  const practices = new Map(
    course.learningItems.map((item) => [item.id, item]),
  );
  return (
    <div className="space-y-3">
      {course.assignments.map((assignment) => {
        const draft = assignment.assignmentVersions.find(
          (version) => !version.publishedAt,
        );
        const published = assignment.assignmentVersions.filter(
          (version) => version.publishedAt,
        );
        const path = `/courses/${course.id}/assignments/${assignment.id}/versions/${draft?.id}`;
        const practice = practices.get(assignment.activityId);
        const blocked = practice && practice.status !== "PUBLISHED";
        return (
          <div
            key={assignment.id}
            className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5"
          >
            <p className="text-sm font-bold text-slate-900">
              {assignment.title}
            </p>
            {published.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {published.map((version) => (
                  <span
                    key={version.id}
                    className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800"
                  >
                    v{version.versionNo} · {version.mode}
                  </span>
                ))}
              </div>
            )}
            {draft && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGES.DRAFT}`}
                  >
                    DRAFT
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    v{draft.versionNo} · {draft.mode}
                  </span>
                  {canEdit && (
                    <span className="ml-auto flex gap-2">
                      <button
                        type="button"
                        disabled={busy || blocked}
                        onClick={() => void run("POST", `${path}/publish`, {})}
                        className="rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        Publish
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete the draft v${draft.versionNo} of "${assignment.title}"? This cannot be undone.`,
                            )
                          )
                            void run("DELETE", path);
                        }}
                        className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                      >
                        Delete draft
                      </button>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">
                  {blocked
                    ? `Publish the practice "${practice.title}" first (Course & Curriculum → Edit & hide content).`
                    : published.length
                      ? `Learners keep using v${published[0].versionNo} until you publish this draft.`
                      : "Learners cannot see this assignment yet."}
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
