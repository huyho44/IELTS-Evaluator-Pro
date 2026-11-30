import { useCallback, useEffect, useState, type FormEvent } from "react";
import Spinner from "../../components/ui/Spinner";
import { discussionError } from "../discussions/discussionsApi";
import { analyticsApi, type AuditEvent, type AuditFilters } from "./analyticsApi";

const EMPTY: AuditFilters = { action: "", entityType: "", entityKey: "", from: "", to: "" };
const toIso = (local: string | undefined) =>
  local ? new Date(local).toISOString() : undefined;

// A7: admin audit log with filters and "load more" paging.
export default function AuditLogPage() {
  const [draft, setDraft] = useState<AuditFilters>(EMPTY);
  const [filters, setFilters] = useState<AuditFilters>(EMPTY);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // State is only set after the request settles, so the initial effect does
  // not trigger a synchronous re-render.
  const fetchPage = useCallback(
    async (next: AuditFilters, after: string | null) => {
      try {
        const page = await analyticsApi.audit(
          { ...next, from: toIso(next.from), to: toIso(next.to) },
          after,
        );
        setEvents((current) => (after ? [...current, ...page.items] : page.items));
        setCursor(page.nextCursor);
        setError("");
      } catch (cause) {
        setError(discussionError(cause, "Unable to load the audit log."));
      } finally {
        setLoading(false);
      }
    },
    [],
  );
  const load = (next: AuditFilters, after: string | null) => {
    setLoading(true);
    void fetchPage(next, after);
  };

  useEffect(() => {
    let active = true;
    analyticsApi
      .audit(EMPTY)
      .then((page) => {
        if (!active) return;
        setEvents(page.items);
        setCursor(page.nextCursor);
      })
      .catch((cause) => {
        if (active) setError(discussionError(cause, "Unable to load the audit log."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFilters({ ...draft });
    load(draft, null);
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
            Audit log
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Every sensitive change: accounts, roles, grades, content, moderation
            and passwords. Newest first.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => load(filters, null)}
          className="ui-btn-secondary min-h-10 shrink-0 whitespace-nowrap"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>
      <form
        onSubmit={submit}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {(
            [
              ["action", "Action", "e.g. PASSWORD_RESET", "text"],
              ["entityType", "Entity type", "e.g. Course", "text"],
              ["entityKey", "Entity id", "", "text"],
              ["from", "From", "", "datetime-local"],
              ["to", "To", "", "datetime-local"],
            ] as const
          ).map(([key, label, placeholder, type]) => (
            <label key={key} className="block min-w-0 text-xs font-medium text-slate-700">
              {label}
              <input
                type={type}
                value={draft[key] ?? ""}
                placeholder={placeholder}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                className="ui-input mt-1 text-sm"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => {
              setDraft(EMPTY);
              setFilters(EMPTY);
              load(EMPTY, null);
            }}
            className="ui-btn-secondary min-h-10"
          >
            Clear
          </button>
          <button type="submit" className="ui-btn-primary min-h-10">
            Filter
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="divide-y divide-slate-100 xl:hidden">
          {events.map((event) => (
            <article key={event.id} className="space-y-2 p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="break-all font-mono text-xs font-semibold text-slate-900">
                  {event.action}
                </span>
                <span className="text-xs tabular-nums text-slate-500">
                  {new Date(event.occurredAt).toLocaleString()}
                </span>
              </div>
              <div className="text-xs text-slate-700">
                <span className="font-semibold">
                  {event.actor ? event.actor.displayName : "System"}
                </span>
                {event.actor && (
                  <span className="ml-1.5 break-all text-slate-500">
                    ({event.actor.email})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                  {event.entityType}
                </span>
                <span
                  title={event.entityKey}
                  className="max-w-full break-all font-mono text-[11px] text-slate-500"
                >
                  {event.entityKey}
                </span>
              </div>
              {event.afterJson != null && (
                <details className="pt-1">
                  <summary className="inline-flex min-h-9 cursor-pointer items-center text-xs font-semibold text-brand-700 hover:underline">
                    Show details
                  </summary>
                  <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-700">
                    {JSON.stringify({ before: event.beforeJson, after: event.afterJson }, null, 2)}
                  </pre>
                </details>
              )}
            </article>
          ))}
        </div>
        <div className="hidden xl:block">
          <table className="w-full table-auto text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">When</th>
                <th className="px-3 py-2.5 font-semibold">Actor</th>
                <th className="px-3 py-2.5 font-semibold">Action</th>
                <th className="px-3 py-2.5 font-semibold">Entity</th>
                <th className="px-3 py-2.5 text-right font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((event) => (
                <tr key={event.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-slate-600">
                    {new Date(event.occurredAt).toLocaleString()}
                  </td>
                  <td className="max-w-[11rem] px-3 py-2.5 text-slate-800">
                    <span className="block truncate font-medium">
                      {event.actor ? event.actor.displayName : "System"}
                    </span>
                    {event.actor && (
                      <span className="block truncate text-xs text-slate-500" title={event.actor.email}>
                        {event.actor.email}
                      </span>
                    )}
                  </td>
                  <td className="max-w-[11rem] break-words px-3 py-2.5 font-mono text-xs font-semibold text-slate-800">
                    {event.action}
                  </td>
                  <td className="max-w-[10rem] px-3 py-2.5 text-xs text-slate-600">
                    <span className="block font-medium text-slate-700">{event.entityType}</span>
                    <span
                      title={event.entityKey}
                      className="block truncate font-mono text-[11px] text-slate-500"
                    >
                      {event.entityKey}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {event.afterJson != null && (
                      <details className="text-left">
                        <summary className="cursor-pointer text-right text-xs font-semibold text-brand-700 hover:underline">
                          Show
                        </summary>
                        <pre className="mt-1.5 max-w-sm overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700">
                          {JSON.stringify({ before: event.beforeJson, after: event.afterJson }, null, 2)}
                        </pre>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && events.length === 0 && !error && (
          <p className="px-4 py-8 text-center text-sm text-slate-500">No matching events.</p>
        )}
      </div>
      <div className="flex items-center gap-3">
        {loading && (
          <span role="status" className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner className="h-4 w-4 text-brand-600" /> Loading...
          </span>
        )}
        {cursor && !loading && (
          <button type="button" onClick={() => load(filters, cursor)} className="ui-btn-secondary">
            Load more
          </button>
        )}
      </div>
    </main>
  );
}
