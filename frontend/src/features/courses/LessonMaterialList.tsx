import type { StoredFile } from "../../lib/api/files";
import LessonFile from "./LessonFile";
import { youtubeEmbedUrl } from "./videoEmbed";

export type LessonMaterialItem = {
  id?: string;
  kind: string;
  position: number;
  contentText?: string | null;
  externalUrl?: string | null;
  fileAsset?: StoredFile | null;
};

function MaterialContent({ material }: { material: LessonMaterialItem }) {
  if (material.kind === "TEXT") {
    return (
      <div className="max-w-3xl whitespace-pre-wrap break-words text-base leading-8 text-slate-700">
        {material.contentText || "No content available."}
      </div>
    );
  }

  if (material.kind === "URL" && material.externalUrl) {
    let safeUrl: URL | null = null;

    try {
      const parsed = new URL(material.externalUrl);

      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        safeUrl = parsed;
      }
    } catch {
      // Invalid links are displayed as unavailable.
    }

    if (!safeUrl) {
      return (
        <p className="text-sm text-slate-500">
          This resource link is unavailable.
        </p>
      );
    }

    const embedUrl = youtubeEmbedUrl(safeUrl.href);
    if (embedUrl) {
      return (
        <figure className="max-w-3xl space-y-2">
          <div className="aspect-video overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
            <iframe
              src={embedUrl}
              title="Lesson video"
              loading="lazy"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
          <figcaption className="text-xs text-slate-500">
            Video not playing?{" "}
            <a
              href={safeUrl.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-700 hover:underline"
            >
              Open on YouTube ↗
            </a>
          </figcaption>
        </figure>
      );
    }

    const host = safeUrl.hostname.toLowerCase();
    const path = safeUrl.pathname.toLowerCase();
    const isVideo =
      [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
        "vimeo.com",
        "player.vimeo.com",
        "loom.com",
        "www.loom.com",
      ].includes(host) || /\.(mp4|webm|mov)$/i.test(path);

    return (
      <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
            {isVideo ? (
              <>
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
                Video resource
              </>
            ) : (
              "External learning resource"
            )}
          </span>
          <p className="truncate text-sm font-medium text-slate-900">
            {safeUrl.hostname}
          </p>
          <p className="truncate text-xs text-slate-500">{safeUrl.href}</p>
        </div>
        <a
          href={safeUrl.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          {isVideo ? "Open video ↗" : "Open learning resource ↗"}
        </a>
      </div>
    );
  }

  if (material.kind === "FILE" && material.fileAsset)
    return <LessonFile file={material.fileAsset} />;

  return (
    <p className="text-sm text-slate-500">
      This attachment is currently unavailable.
    </p>
  );
}

export default function LessonMaterialList({
  materials,
}: {
  materials: LessonMaterialItem[];
}) {
  if (materials.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        No learning materials available yet.
      </p>
    );
  }

  return (
    <div className="max-w-[68ch] space-y-6">
      {[...materials]
        .sort((a, b) => a.position - b.position)
        .map((material, index) => (
          <MaterialContent
            key={material.id ?? `${material.kind}-${material.position}-${index}`}
            material={material}
          />
        ))}
    </div>
  );
}
