import { useEffect, useRef, useState } from "react";
import {
  getPracticeAssessments,
  PracticeApiError,
  type PracticeAssessment,
} from "./practiceApi";

type Props = {
  submissionId: string;
  accessToken: string;
  refreshSignal?: number;
  onResultsLoaded?: (results: PracticeAssessment[]) => void;
  onSessionExpired?: () => void;
};

export default function PracticeAssessmentPanel({
  submissionId,
  accessToken,
  refreshSignal = 0,
  onResultsLoaded,
  onSessionExpired,
}: Props) {
  const [results, setResults] = useState<PracticeAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const onResultsLoadedRef = useRef(onResultsLoaded);

  useEffect(() => {
    onResultsLoadedRef.current = onResultsLoaded;
  }, [onResultsLoaded]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError("");

      try {
        const data = await getPracticeAssessments(
          submissionId,
          accessToken,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setResults(data);
          if (data.length > 0) {
            onResultsLoadedRef.current?.(data);
          }
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load your result.",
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
  }, [submissionId, accessToken, onSessionExpired, reloadKey, refreshSignal]);

  return (
    <section className="mt-4 rounded-xl border border-brand-200/90 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold text-slate-900">
          Reading result
        </h3>
        <button
          type="button"
          disabled={loading}
          onClick={() => setReloadKey((value) => value + 1)}
          className="ui-btn-secondary min-h-9 px-3 py-1.5 text-xs"
        >
          Refresh result
        </button>
      </div>

      {loading ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Loading result...
        </p>
      ) : error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      ) : results.length === 0 ? (
        <p className="mt-3 text-sm leading-6 text-slate-600">
          No Reading result is available to view yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {results.map((result) => (
            <li key={result.id}>
              <p className="inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                {result.isOfficial ? "Official result" : "Result"}
              </p>

              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {result.rawScore}
                <span className="text-lg font-medium text-slate-500">
                  {" "}/ {result.maxScore}
                </span>
              </p>

            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
