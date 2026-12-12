import { useState } from "react";
import { formatFileSize, loadFile, type StoredFile } from "../../lib/api/files";

// An uploaded PDF of a lesson. It opens in a new tab, or is downloaded when the
// browser blocks that tab.
export default function LessonFile({ file }: { file: StoredFile }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setOpening(true);
    setError("");
    // Opened during the click; browsers block tabs opened after a request.
    const tab = window.open("", "_blank");
    try {
      const url = URL.createObjectURL(await loadFile(file.id));
      if (tab) tab.location.href = url;
      else {
        const link = document.createElement("a");
        link.href = url;
        link.download = file.originalName;
        link.click();
      }
      // The tab needs the address only until the document has loaded.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      setError("This file could not be opened. Try again.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-brand-200 bg-slate-50 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
            PDF · {formatFileSize(file.byteSize)}
          </span>
          <p className="break-words text-sm font-medium text-slate-900">
            {file.originalName}
          </p>
        </div>
        <button
          type="button"
          disabled={opening}
          onClick={() => void open()}
          aria-label={`Open ${file.originalName}`}
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
        >
          {opening ? "Opening..." : "Open PDF ↗"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
