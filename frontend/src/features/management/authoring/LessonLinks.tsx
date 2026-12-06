import { useEffect, useRef, useState } from "react";
import { field } from "../managementApi";
import { MAX_LESSON_LINKS } from "./lessonLinkUtils";

const smallButton =
  "rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";

// Ordered list of video/resource links for a lesson. YouTube links play inside
// the lesson page; other links open in a new tab.
export function LessonLinksEditor({
  links,
  onChange,
  name,
}: {
  links: string[];
  onChange: (links: string[]) => void;
  // When set, each row is a named input so a plain <form> submits the list.
  name?: string;
}) {
  const move = (from: number, to: number) => {
    const next = [...links];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium text-slate-700">
        Video and resource links (optional)
      </legend>
      <p className="text-[11px] text-slate-500">
        YouTube videos play inside the lesson. Other links open in a new tab.
        Links appear after the lesson text, in this order.
      </p>
      {links.map((link, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="url"
            name={name}
            value={link}
            onChange={(event) =>
              onChange(
                links.map((old, i) => (i === index ? event.target.value : old)),
              )
            }
            placeholder="https://www.youtube.com/watch?v=..."
            aria-label={`Link ${index + 1}`}
            maxLength={2048}
            className={`${field} min-w-0 flex-1`}
          />
          <button
            type="button"
            onClick={() => move(index, index - 1)}
            disabled={index === 0}
            aria-label={`Move link ${index + 1} up`}
            className={smallButton}
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => move(index, index + 1)}
            disabled={index === links.length - 1}
            aria-label={`Move link ${index + 1} down`}
            className={smallButton}
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onChange(links.filter((_, i) => i !== index))}
            aria-label={`Remove link ${index + 1}`}
            className={`${smallButton} text-rose-700`}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...links, ""])}
        disabled={links.length >= MAX_LESSON_LINKS}
        className="text-xs font-semibold text-brand-700 hover:underline disabled:opacity-40"
      >
        + Add video or link
      </button>
    </fieldset>
  );
}

// Uncontrolled variant for FormData forms: read the values with
// data.getAll(name) and the list clears itself when the form is reset.
export function LessonLinksInput({ name }: { name: string }) {
  const [links, setLinks] = useState<string[]>([]);
  const anchor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const clear = () => setLinks([]);
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);
  return (
    <div>
      <span ref={anchor} hidden />
      <LessonLinksEditor links={links} onChange={setLinks} name={name} />
    </div>
  );
}
