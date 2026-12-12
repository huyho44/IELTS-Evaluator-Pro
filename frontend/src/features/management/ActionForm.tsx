import type { FormEvent, ReactNode } from "react";
import { panel } from "./managementApi";

export type RoleVariant = "admin" | "instructor" | "student";

const PRIMARY_BUTTON =
  "inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50";

const VARIANT_BUTTONS: Record<RoleVariant, string> = {
  admin: PRIMARY_BUTTON,
  instructor: PRIMARY_BUTTON,
  student: PRIMARY_BUTTON,
};

export default function ActionForm({
  title,
  busy,
  children,
  submit,
  label = "Save",
  draftLabel,
  variant = "student",
  resetOnSuccess = true,
  submitDisabled = false,
}: {
  title: string;
  busy: boolean;
  children: ReactNode;
  submit: (data: FormData) => Promise<boolean>;
  label?: string;
  // Adds a second submit button. The form data then has status DRAFT or PUBLISHED.
  draftLabel?: string;
  variant?: RoleVariant;
  resetOnSuccess?: boolean;
  submitDisabled?: boolean;
}) {
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const saved = await submit(new FormData(form, submitter));
    if (saved && resetOnSuccess) form.reset();
  }
  return (
    <form
      onSubmit={(event) => void handle(event)}
      className={`${panel} shadow-2xs`}
    >
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <fieldset disabled={busy} className="min-w-0 space-y-3.5">
        {children}
        <div className="flex flex-wrap gap-2 pt-1">
          {/* First in the form, so pressing Enter saves a draft. */}
          {draftLabel && (
            <button
              type="submit"
              name="status"
              value="DRAFT"
              disabled={busy || submitDisabled}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {draftLabel}
            </button>
          )}
          <button
            className={VARIANT_BUTTONS[variant]}
            disabled={busy || submitDisabled}
            type="submit"
            {...(draftLabel ? { name: "status", value: "PUBLISHED" } : {})}
          >
            {busy ? "Saving..." : label}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
