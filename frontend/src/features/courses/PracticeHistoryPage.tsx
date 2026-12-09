import AttemptStatusBadge from "./AttemptStatusBadge";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    getPracticeHistory,
    PracticeApiError,
    type PracticeHistoryEntry,
} from "./practiceApi";

type Props = {
    accessToken?: string | null;
    onSessionExpired?: () => void;
};

function HistoryContent({ accessToken, onSessionExpired }: Props) {
    const [entries, setEntries] = useState<PracticeHistoryEntry[]>([]);
    const [loading, setLoading] = useState(Boolean(accessToken));
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!accessToken) return;

        const token = accessToken;
        const controller = new AbortController();

        async function load() {
            setLoading(true);
            setError("");

            try {
                const data = await getPracticeHistory(token, controller.signal);

                if (!controller.signal.aborted) setEntries(data);
            } catch (cause) {
                if (!controller.signal.aborted) {
                    setError(
                        cause instanceof Error ? cause.message : "Unable to load history.",
                    );

                    if (cause instanceof PracticeApiError && cause.status === 401) {
                        onSessionExpired?.();
                    }
                }
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }

        void load();
        return () => controller.abort();
    }, [accessToken, onSessionExpired, reloadKey]);

    return (
        <div className="student-surface-overview min-h-[calc(100vh-4rem)]">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            <Link
                to="/courses"
                className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-600 hover:underline"
            >
                ← Back to courses
            </Link>

            <header className="mt-2 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/80 pb-5">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 sm:text-[28px]">
                        My practice attempts
                    </h1>
                </div>
                {accessToken && !loading && !error && entries.length > 0 && (
                    <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold tabular-nums text-slate-600 shadow-2xs">
                        {entries.length} {entries.length === 1 ? "attempt" : "attempts"}
                    </span>
                )}
            </header>

            {!accessToken ? (
                <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-card">
                    <p className="text-sm text-slate-600">
                        Sign in to view your practice history.
                    </p>
                </section>
            ) : loading ? (
                <p
                    role="status"
                    className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-card"
                >
                    Loading history...
                </p>
            ) : error ? (
                <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-card">
                    <p role="alert" className="text-sm text-red-700">
                        {error}
                    </p>
                    <button
                        type="button"
                        onClick={() => setReloadKey((value) => value + 1)}
                        className="mt-3 font-semibold text-brand-600 hover:underline"
                    >
                        Try again
                    </button>
                </section>
            ) : entries.length === 0 ? (
                <p className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-card">
                    No practice attempts yet.
                </p>
            ) : (
                <section
                    aria-label="Practice attempts list"
                    className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
                >
                    <ul className="divide-y divide-slate-100">
                        {entries.map((entry) => {
                            const assignmentTitle =
                                entry.assignmentVersion?.assignment?.title;
                            const courseTitle =
                                entry.assignmentVersion?.assignment?.course?.title;
                            const modeLabel =
                                entry.assignmentVersion?.mode === "GRADED"
                                    ? "Graded"
                                    : entry.assignmentVersion?.mode === "PRACTICE"
                                      ? "Practice"
                                      : null;
                            return (
                            <li
                                key={entry.id}
                                className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="break-words text-base font-bold text-slate-900">
                                            {assignmentTitle ?? `Attempt ${entry.attemptNo}`}
                                        </h2>
                                        {assignmentTitle && (
                                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                                                Attempt {entry.attemptNo}
                                            </span>
                                        )}
                                        <AttemptStatusBadge status={entry.status} />
                                        {modeLabel && (
                                            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                                                {modeLabel}
                                            </span>
                                        )}
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600">
                                        {courseTitle && (
                                            <span className="font-medium text-slate-700">
                                                {courseTitle}
                                            </span>
                                        )}
                                        <span>Started {new Date(entry.startedAt).toLocaleString()}</span>
                                        <span>
                                            {entry.submissionRevisions.length}{" "}
                                            {entry.submissionRevisions.length === 1 ? "submission" : "submissions"}
                                        </span>
                                    </div>
                                </div>
                                <Link
                                    to={`/attempts/${encodeURIComponent(entry.id)}`}
                                    className="ui-btn-secondary w-full shrink-0 sm:w-auto"
                                >
                                    Open →
                                </Link>
                            </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </main>
        </div>
    );
}

export default function PracticeHistoryPage(props: Props) {
    return (
        <HistoryContent
            key={props.accessToken ?? "signed-out"}
            {...props}
        />
    );
}