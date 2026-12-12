import { useEffect, useId, useRef, useState } from "react";
import { field, selectField } from "../managementApi";
import {
  STATUS_BADGES,
  changedFields,
  type AuthoringProps,
  type CourseRow,
} from "./authoringTypes";
import { LessonLinksEditor } from "./LessonLinks";
import { LessonFilesEditor } from "./FileUploads";
import { cleanLinks, sameLinks } from "./lessonLinkUtils";
import { courseOutline, moveItem } from "./courseOrder";
import LessonMaterialList, {
  type LessonMaterialItem,
} from "../../courses/LessonMaterialList";

type Section = CourseRow["chapters"][number];
type Item = CourseRow["learningItems"][number];

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGES[status] ?? STATUS_BADGES.HIDDEN}`}
    >
      {status}
    </span>
  );
}

// A8: edit titles, order, lesson text, links and PDFs; publish or delete drafts; hide
// or show sections and items. Hidden content disappears for learners but
// attempts and evidence are kept.
export default function ContentEditor({ course, busy, run }: AuthoringProps) {
  const sections = [...course.chapters].sort((a, b) => a.position - b.position);
  const outline = courseOutline(course).filter(
    (section) => section.id || section.items.length,
  );
  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div>
        <h2 className="text-base font-bold text-slate-900">
          Edit and hide content
        </h2>
      </div>
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Sections
        </h3>
        {sections.length ? (
          sections.map((section) => (
            <SectionRow
              key={`${section.id}:${section.title}:${section.position}:${section.status}`}
              courseId={course.id}
              section={section}
              busy={busy}
              run={run}
            />
          ))
        ) : (
          <p className="text-xs text-slate-500">No sections yet.</p>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Lessons and practices
        </h3>
        <p className="text-xs text-slate-500">
          Use the arrows to change the order learners see. Moving an item to
          another section puts it last there.
        </p>
        {outline.length ? (
          outline.map((section) => {
            const ids = section.items.map((item) => item.id);
            const move = (from: number, to: number) =>
              void run("PUT", `/courses/${course.id}/items/order`, {
                sectionId: section.id || null,
                itemIds: moveItem(ids, from, to),
              });
            return (
              <div key={section.id} className="space-y-2 pt-2">
                <h4 className="text-sm font-semibold text-slate-800">
                  {section.title}
                </h4>
                {section.items.map((item, index) => (
                  <ItemRow
                    key={`${item.id}:${item.title}:${item.status}:${item.chapterId}`}
                    courseId={course.id}
                    item={item}
                    number={index + 1}
                    onUp={index > 0 ? () => move(index, index - 1) : undefined}
                    onDown={
                      index < ids.length - 1
                        ? () => move(index, index + 1)
                        : undefined
                    }
                    sections={sections}
                    busy={busy}
                    run={run}
                  />
                ))}
                {!section.items.length && (
                  <p className="text-xs text-slate-500">
                    No items in this section yet.
                  </p>
                )}
              </div>
            );
          })
        ) : (
          <p className="text-xs text-slate-500">No learning items yet.</p>
        )}
      </div>
    </section>
  );
}

function SectionRow({
  courseId,
  section,
  busy,
  run,
}: {
  courseId: string;
  section: Section;
  busy: boolean;
  run: AuthoringProps["run"];
}) {
  const [title, setTitle] = useState(section.title);
  const [position, setPosition] = useState(section.position);
  const path = `/courses/${courseId}/sections/${section.id}`;
  const changes = changedFields(
    { title: section.title, position: section.position },
    { title: title.trim(), position },
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (Object.keys(changes).length) void run("PATCH", path, changes);
      }}
      className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 p-3"
    >
      <label className="min-w-40 flex-1 text-xs font-medium text-slate-700">
        Title
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={240}
          className={`${field} mt-1`}
        />
      </label>
      <label className="w-20 text-xs font-medium text-slate-700">
        Order
        <input
          type="number"
          min={1}
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
          className={`${field} mt-1`}
        />
      </label>
      <StatusBadge status={section.status} />
      <button
        type="submit"
        disabled={busy || !Object.keys(changes).length}
        className="rounded-lg bg-brand-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
      >
        Save
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void run("PATCH", path, {
            status: section.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED",
          })
        }
        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
      >
        {section.status === "PUBLISHED" ? "Hide" : "Show"}
      </button>
    </form>
  );
}

function ItemRow({
  courseId,
  item,
  number,
  onUp,
  onDown,
  sections,
  busy,
  run,
}: {
  courseId: string;
  item: Item;
  number: number;
  onUp?: () => void;
  onDown?: () => void;
  sections: Section[];
  busy: boolean;
  run: AuthoringProps["run"];
}) {
  const textMaterial = item.lesson?.lessonMaterials.find(
    (material) => material.kind === "TEXT",
  );
  const initial = {
    title: item.title,
    sectionId: item.chapterId,
    summary: item.lesson?.summary ?? "",
    contentText: textMaterial?.contentText ?? "",
  };
  const initialLinks = [...(item.lesson?.lessonMaterials ?? [])]
    .filter((material) => material.kind === "URL" && material.externalUrl)
    .sort((a, b) => a.position - b.position)
    .map((material) => material.externalUrl as string);
  const initialFiles = [...(item.lesson?.lessonMaterials ?? [])]
    .sort((a, b) => a.position - b.position)
    .flatMap((material) => material.fileAsset ?? []);
  const [draft, setDraft] = useState(initial);
  const [links, setLinks] = useState(initialLinks);
  const [files, setFiles] = useState(initialFiles);
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewTitleId = useId();
  const previewDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!previewOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [previewOpen]);

  const previewMaterials: LessonMaterialItem[] = [
    ...(draft.contentText.trim()
      ? [
          {
            id: "preview-text",
            kind: "TEXT",
            position: 1,
            contentText: draft.contentText,
          },
        ]
      : []),
    ...cleanLinks(links).map((url, index) => ({
      id: `preview-url-${index}`,
      kind: "URL",
      position: index + 2,
      externalUrl: url,
    })),
    ...files.map((file, index) => ({
      id: `preview-file-${file.id}`,
      kind: "FILE",
      position: cleanLinks(links).length + index + 2,
      fileAsset: file,
    })),
  ];
  const path = `/courses/${courseId}/items/${item.id}`;
  const linksChanged = !sameLinks(cleanLinks(links), initialLinks);
  const fileIds = files.map((file) => file.id);
  const filesChanged = !sameLinks(
    fileIds,
    initialFiles.map((file) => file.id),
  );
  const resources = initialLinks.length + initialFiles.length;
  const changes = {
    ...changedFields(initial, {
      ...draft,
      title: draft.title.trim(),
    }),
    ...(linksChanged ? { links: cleanLinks(links) } : {}),
    ...(filesChanged ? { fileIds } : {}),
  };
  const section = sections.find((row) => row.id === item.chapterId);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (Object.keys(changes).length) void run("PATCH", path, changes);
      }}
      className="space-y-2 rounded-xl border border-slate-200 p-3"
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex items-center gap-1 pb-1">
          <span className="w-6 text-center text-sm font-semibold tabular-nums text-slate-500">
            {number}
          </span>
          {(
            [
              ["up", "↑", onUp],
              ["down", "↓", onDown],
            ] as const
          ).map(([direction, arrow, move]) => (
            <button
              key={direction}
              type="button"
              disabled={busy || !move}
              onClick={move}
              aria-label={`Move ${item.title} ${direction}`}
              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              {arrow}
            </button>
          ))}
        </div>
        <label className="min-w-40 flex-1 text-xs font-medium text-slate-700">
          {item.kind === "LESSON"
            ? "Lesson title"
            : `${item.practiceActivity?.skillArea ?? "Practice"} title`}
          <input
            value={draft.title}
            onChange={(event) =>
              setDraft({ ...draft, title: event.target.value })
            }
            required
            maxLength={240}
            className={`${field} mt-1`}
          />
        </label>
        <label className="w-44 text-xs font-medium text-slate-700">
          Section
          <select
            value={draft.sectionId ?? ""}
            onChange={(event) =>
              setDraft({ ...draft, sectionId: event.target.value || null })
            }
            className={`${selectField} mt-1`}
          >
            <option value="">No section</option>
            {sections.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
              </option>
            ))}
          </select>
        </label>
        <StatusBadge status={item.status} />
        {section && section.status !== "PUBLISHED" && (
          <span className="text-[11px] font-semibold text-slate-500">
            (section hidden)
          </span>
        )}
      </div>
      {item.kind === "LESSON" && (
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              {open
                ? "Hide lesson content"
                : `Edit lesson content${resources ? ` (${resources} resource${resources > 1 ? "s" : ""})` : ""}`}
            </button>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded-md border border-brand-200 bg-brand-50/70 px-2.5 py-1 text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-100"
            >
              Preview
            </button>
          </div>
          {previewOpen && (
            <dialog
              ref={previewDialogRef}
              aria-labelledby={previewTitleId}
              onCancel={(event) => {
                event.preventDefault();
                setPreviewOpen(false);
              }}
              onClick={(event) => {
                if (event.target === event.currentTarget) setPreviewOpen(false);
              }}
              className="fixed inset-0 m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl bg-transparent p-0 backdrop:bg-slate-900/45 backdrop:backdrop-blur-[2px]"
            >
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-popover sm:p-7">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="min-w-0 space-y-1">
                    <span className="inline-flex rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800">
                      Instructor preview · Read-only
                    </span>
                    <h3
                      id={previewTitleId}
                      className="break-words text-xl font-bold text-slate-900"
                    >
                      {draft.title.trim() || item.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close lesson preview"
                    onClick={() => setPreviewOpen(false)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>
                {draft.summary.trim() && (
                  <p className="border-b border-slate-100 pb-4 text-sm leading-6 text-slate-600">
                    {draft.summary}
                  </p>
                )}
                <LessonMaterialList materials={previewMaterials} />
              </div>
            </dialog>
          )}
          {open && (
            <div className="mt-2 space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Summary
                <input
                  value={draft.summary}
                  onChange={(event) =>
                    setDraft({ ...draft, summary: event.target.value })
                  }
                  className={`${field} mt-1`}
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Lesson content
                <textarea
                  rows={6}
                  value={draft.contentText}
                  onChange={(event) =>
                    setDraft({ ...draft, contentText: event.target.value })
                  }
                  required
                  className={`${field} mt-1`}
                />
              </label>
              <LessonLinksEditor links={links} onChange={setLinks} />
              <LessonFilesEditor files={files} onChange={setFiles} />
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy || !Object.keys(changes).length}
          className="rounded-lg bg-brand-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
        >
          Save changes
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run("PATCH", path, {
              status: item.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED",
            })
          }
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          {item.status === "PUBLISHED" ? "Hide from learners" : "Publish"}
        </button>
        {item.status === "DRAFT" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  `Delete the draft "${item.title}"? This cannot be undone.`,
                )
              )
                void run("DELETE", path);
            }}
            className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
          >
            Delete draft
          </button>
        )}
      </div>
    </form>
  );
}
