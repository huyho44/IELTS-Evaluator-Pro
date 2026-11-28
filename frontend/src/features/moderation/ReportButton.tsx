import { useEffect, useId, useRef, useState } from "react";
import { discussionError } from "../discussions/discussionsApi";
import { moderationApi, type ReportTargetType } from "./moderationApi";

// Accessible modal "Report" control for posts, lessons/practices and courses.
export default function ReportButton({
  targetType,
  targetId,
  label = "Report",
  className = "text-xs font-semibold text-slate-600 hover:text-red-600 hover:underline",
}: {
  targetType: ReportTargetType;
  targetId: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const id = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    textareaRef.current?.focus();
    return () => dialog.close();
  }, [open]);

  function closeModal() {
    dialogRef.current?.close();
    setOpen(false);
    triggerRef.current?.focus();
  }

  if (sent)
    return (
      <span role="status" className="text-xs font-medium text-emerald-700">
        Thanks. Your report was sent to the moderators.
      </span>
    );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-transparent p-0 backdrop:bg-slate-900/45 backdrop:backdrop-blur-[2px]"
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            closeModal();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (busy || !reason.trim()) return;
              setBusy(true);
              setError("");
              moderationApi
                .report(targetType, targetId, reason.trim())
                .then(() => {
                  closeModal();
                  setSent(true);
                })
                .catch((cause) =>
                  setError(
                    discussionError(cause, "Unable to send the report."),
                  ),
                )
                .finally(() => setBusy(false));
            }}
            className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-popover sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={titleId} className="text-base font-bold text-slate-900">
                {label}
              </h2>
              <button
                type="button"
                aria-label="Close report dialog"
                onClick={closeModal}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                ✕
              </button>
            </div>
            <div>
              <label
                htmlFor={id}
                className="block text-sm font-medium text-slate-700"
              >
                Why is this content inappropriate?
              </label>
              <textarea
                ref={textareaRef}
                id={id}
                rows={3}
                maxLength={2000}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="ui-input mt-2 text-sm"
              />
            </div>
            {error && (
              <p role="alert" className="text-xs text-red-700">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="ui-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !reason.trim()}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? "Sending..." : "Send report"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
