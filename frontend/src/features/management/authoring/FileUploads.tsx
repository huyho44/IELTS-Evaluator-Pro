import { useEffect, useRef, useState, type ChangeEvent } from "react";
import AudioPlayer from "../../../components/AudioPlayer";
import {
  MAX_FILE_BYTES,
  fileProblem,
  formatFileSize,
  uploadFile,
  type StoredFile,
} from "../../../lib/api/files";
import { managementError } from "../managementApi";

// Must match MAX_LESSON_FILES in backend/src/files/file-types.ts.
const MAX_LESSON_FILES = 10;
const LIMIT = formatFileSize(MAX_FILE_BYTES);
const uploadButton =
  "relative inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-brand-500";

// Uploads the chosen files one after another. The surrounding form cannot be
// submitted meanwhile, so a file is never left out by accident.
function UploadInput({
  label,
  hint,
  accept,
  room,
  onUploaded,
}: {
  label: string;
  hint: string;
  accept: string;
  // How many more files may be added.
  room: number;
  onUploaded: (file: StoredFile) => void;
}) {
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = [...(input.files ?? [])];
    if (!files.length) return;
    const problem =
      files.length > room
        ? `You can add ${room} more file${room === 1 ? "" : "s"}.`
        : files.map(fileProblem).find(Boolean);
    setError(problem ?? "");
    if (problem) {
      input.value = "";
      return;
    }
    input.setCustomValidity("Wait until the upload has finished.");
    try {
      for (const file of files) {
        setProgress(`Uploading ${file.name}...`);
        onUploaded(
          await uploadFile(file, (percent) =>
            setProgress(`Uploading ${file.name}... ${percent}%`),
          ),
        );
      }
    } catch (cause) {
      setError(managementError(cause));
    } finally {
      setProgress("");
      input.setCustomValidity("");
      input.value = "";
    }
  }

  return (
    <div>
      <label className={`${uploadButton} ${progress ? "opacity-50" : ""}`}>
        {label}
        <input
          type="file"
          accept={accept}
          multiple={room > 1}
          aria-disabled={Boolean(progress)}
          onClick={(event) => {
            if (progress) event.preventDefault();
          }}
          onChange={(event) => void choose(event)}
          className="sr-only"
        />
      </label>
      <p role="status" className="mt-1 text-xs text-slate-500">
        {progress || hint}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function UploadedFile({
  file,
  onRemove,
}: {
  file: StoredFile;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 break-words text-slate-800">
        {file.originalName}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-slate-500">
        {formatFileSize(file.byteSize)}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.originalName}`}
        className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
      >
        Remove
      </button>
    </div>
  );
}

export function LessonFilesEditor({
  files,
  onChange,
  name,
}: {
  files: StoredFile[];
  onChange: (update: (files: StoredFile[]) => StoredFile[]) => void;
  // When set, the file ids are submitted with a plain <form>.
  name?: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-800">
        PDF documents (optional)
      </p>
      {files.map((file) => (
        <div key={file.id}>
          {name && <input type="hidden" name={name} value={file.id} />}
          <UploadedFile
            file={file}
            onRemove={() =>
              onChange((current) => current.filter((f) => f.id !== file.id))
            }
          />
        </div>
      ))}
      {files.length < MAX_LESSON_FILES && (
        <UploadInput
          label="Upload PDF"
          hint={`PDF, up to ${LIMIT} each. Only learners in this course can open them.`}
          accept="application/pdf,.pdf"
          room={MAX_LESSON_FILES - files.length}
          onUploaded={(file) => onChange((current) => [...current, file])}
        />
      )}
    </div>
  );
}

// Uncontrolled variant for FormData forms: read the ids with data.getAll(name);
// the list clears itself when the form is reset.
export function LessonFilesInput({ name }: { name: string }) {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const anchor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const clear = () => setFiles([]);
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);
  return (
    <div>
      <span ref={anchor} hidden />
      <LessonFilesEditor files={files} onChange={setFiles} name={name} />
    </div>
  );
}

export function QuizAudioInput({
  audio,
  onChange,
}: {
  audio: StoredFile | null;
  onChange: (audio: StoredFile | null) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-800">Audio recording</p>
      {audio ? (
        <>
          <UploadedFile file={audio} onRemove={() => onChange(null)} />
          <AudioPlayer
            fileId={audio.id}
            label="Preview of the audio recording"
          />
        </>
      ) : (
        <UploadInput
          label="Upload audio"
          hint={`MP3, M4A, WAV or OGG, up to ${LIMIT}.`}
          accept="audio/*,.mp3,.m4a,.wav,.ogg"
          room={1}
          onUploaded={onChange}
        />
      )}
    </div>
  );
}
