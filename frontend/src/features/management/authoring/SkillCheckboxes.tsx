import { useEffect, useRef, useState } from "react";
import type { SkillRow } from "./authoringTypes";

// Target skills for a plain <form>: read them with data.getAll(name). At least
// one is required, which checkboxes cannot express with `required` on their own.
export default function SkillCheckboxes({
  name,
  skills,
}: {
  name: string;
  skills: SkillRow[];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.setCustomValidity(
      selected.length ? "" : "Choose at least one skill.",
    );
  }, [selected, skills]);

  useEffect(() => {
    const form = first.current?.form;
    if (!form) return;
    const clear = () => setSelected([]);
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, [skills.length]);

  return (
    <fieldset className="rounded-xl border border-slate-200 p-3">
      <legend className="px-1 text-sm font-medium text-slate-800">
        Target skills (choose at least one)
      </legend>
      {skills.length ? (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {skills.map((skill, index) => (
            <label key={skill.id} className="flex items-center gap-2 text-sm">
              <input
                ref={index === 0 ? first : undefined}
                type="checkbox"
                name={name}
                value={skill.id}
                checked={selected.includes(skill.id)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, skill.id]
                      : selected.filter((id) => id !== skill.id),
                  )
                }
                className="size-4 rounded border-slate-300"
              />
              {skill.name}
            </label>
          ))}
        </div>
      ) : (
        <p className="text-xs text-amber-700">
          No published skills in this area yet.
        </p>
      )}
    </fieldset>
  );
}
