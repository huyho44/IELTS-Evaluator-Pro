import { useEffect, useRef, useState, type ReactNode } from "react";
import { selectField } from "../managementApi";
import { STATUS_BADGES, type CourseRow } from "./authoringTypes";
import {
  courseOutline,
  itemKind,
  placementBody,
  sectionItems,
  type Placement,
} from "./courseOrder";

const END: Placement = { sectionId: "", slot: null };

// Choose a section, see what it contains and pick where the new item goes.
export default function PlacementPicker({
  course,
  value,
  onChange,
  title,
  kind,
}: {
  course: CourseRow;
  value: Placement;
  onChange: (value: Placement) => void;
  title: string;
  kind: string;
}) {
  const items = sectionItems(course, value.sectionId);
  const slot = Math.min(value.slot ?? items.length, items.length);
  const rows: ReactNode[] = [];
  for (let index = 0; index <= items.length; index++) {
    rows.push(
      index === slot ? (
        <li
          key="new"
          aria-current="true"
          className="flex items-center gap-2 rounded-lg border-2 border-brand-600 bg-brand-50 px-3 py-2 text-sm"
        >
          <span className="min-w-0 flex-1 break-words font-semibold text-brand-900">
            {index + 1}. {title.trim() || `Your new ${kind.toLowerCase()}`}
          </span>
          <span className="shrink-0 text-[11px] font-semibold text-brand-800">
            {kind}
          </span>
        </li>
      ) : (
        <li key={`slot-${index}`}>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                slot: index === items.length ? null : index,
              })
            }
            aria-label={
              index ? `Place after ${items[index - 1].title}` : "Place first"
            }
            className="flex w-full items-center gap-2 rounded py-1 text-[11px] font-medium text-slate-500 before:flex-1 before:border-t before:border-dashed before:border-slate-300 after:flex-1 after:border-t after:border-dashed after:border-slate-300 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            Place here
          </button>
        </li>
      ),
    );
    const item = items[index];
    if (item)
      rows.push(
        <li
          key={item.id}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <span className="min-w-0 flex-1 break-words text-slate-800">
            {index + (index >= slot ? 2 : 1)}. {item.title}
          </span>
          {item.status !== "PUBLISHED" && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGES[item.status] ?? STATUS_BADGES.HIDDEN}`}
            >
              {item.status}
            </span>
          )}
          <span className="shrink-0 text-[11px] font-semibold text-slate-500">
            {itemKind(item)}
          </span>
        </li>,
      );
  }
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-800">
        Section
        <select
          value={value.sectionId}
          onChange={(event) =>
            onChange({ sectionId: event.target.value, slot: null })
          }
          className={`${selectField} mt-1`}
        >
          {courseOutline(course).map((section) => (
            <option key={section.id} value={section.id}>
              {section.title} ({section.items.length})
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm font-medium text-slate-800">
        Position in this section
      </p>
      <ol className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/70 p-2">
        {rows}
      </ol>
      <p aria-live="polite" className="text-xs text-slate-600">
        {!items.length
          ? "This will be the first item here."
          : slot === 0
            ? "Learners will see this first."
            : `Learners will see this after "${items[slot - 1].title}".`}
      </p>
    </div>
  );
}

// Variant for FormData forms: read it with readPlacement(data). The preview
// follows the form's "title" field, and a reset keeps the chosen section.
export function PlacementInput({
  course,
  kind,
}: {
  course: CourseRow;
  kind: string;
}) {
  const [value, setValue] = useState(END);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const typed = (event: Event) => {
      if (
        event.target instanceof HTMLInputElement &&
        event.target.name === "title"
      )
        setTitle(event.target.value);
    };
    const reset = () => {
      setTitle("");
      setValue((current) => ({ ...current, slot: null }));
    };
    form.addEventListener("input", typed);
    form.addEventListener("reset", reset);
    return () => {
      form.removeEventListener("input", typed);
      form.removeEventListener("reset", reset);
    };
  }, []);
  return (
    <>
      <input
        ref={input}
        type="hidden"
        name="placement"
        value={JSON.stringify(placementBody(course, value))}
      />
      <PlacementPicker
        course={course}
        value={value}
        onChange={setValue}
        title={title}
        kind={kind}
      />
    </>
  );
}
