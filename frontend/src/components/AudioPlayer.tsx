import { useEffect, useState } from "react";
import { loadFile } from "../lib/api/files";
import Spinner from "./ui/Spinner";

export default function AudioPlayer({
  fileId,
  label,
}: {
  fileId: string;
  label: string;
}) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    loadFile(fileId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl("");
    };
  }, [fileId, retry]);

  if (failed)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
      >
        The audio could not be played.
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setRetry((value) => value + 1);
          }}
          className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold hover:bg-red-100"
        >
          Try again
        </button>
      </div>
    );
  if (!url)
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
        <Spinner className="h-4 w-4" />
        Loading audio…
      </p>
    );
  return (
    <audio
      controls
      src={url}
      aria-label={label}
      onError={() => setFailed(true)}
      className="w-full"
    />
  );
}
