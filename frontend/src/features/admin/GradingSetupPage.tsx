import { useRef, useState } from "react";
import ActionForm from "../management/ActionForm";
import {
  field,
  managementRequest,
  panel,
  selectField,
  type Catalog,
} from "../management/managementApi";
import AdminSection from "./AdminSection";
import {
  nextPromptVersion,
  rubricSetups,
  type GradingConfig,
} from "./gradingSetup";
import { useAdminSection, type AdminMutation } from "./useAdminSection";

type Template = { instructions: string; schema: unknown };

const PROVIDERS: Record<string, string> = {
  OPENAI: "OpenAI Responses",
  JSON_HTTP: "Custom JSON gateway",
};

const loadSetup = async () => {
  const [catalog, template] = await Promise.all([
    managementRequest<Catalog>("GET", "/authoring/catalog"),
    managementRequest<Template>("GET", "/grading/templates/writing-task-2"),
  ]);
  return { catalog, template };
};

const describe = (config: GradingConfig) =>
  `${PROVIDERS[config.provider] ?? config.provider} · ${config.modelId}`;

const origin = (config: GradingConfig) =>
  `Prompt ${config.promptVersion.promptCode} v${config.promptVersion.versionNo} · saved ${new Date(config.createdAt).toLocaleString()}`;

// Admins choose how AI grades Writing. Rubrics themselves are published by
// instructors in Course authoring.
export default function GradingSetupPage() {
  const { data, loading, busy, error, message, reload, run } =
    useAdminSection(loadSetup);
  const [rubricId, setRubricId] = useState("");
  const form = useRef<HTMLDivElement>(null);
  const setups = data ? rubricSetups(data.catalog) : [];

  function configure(id: string) {
    setRubricId(id);
    form.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    form.current?.querySelector("select")?.focus({ preventScroll: true });
  }

  return (
    <AdminSection
      title="Grading setup"
      loading={loading}
      error={error}
      message={message}
      reload={reload}
    >
      {data && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className={`${panel} shadow-2xs`}>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Grading by rubric
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                New Writing submissions use the current AI configuration of
                their rubric. Without one, they go to instructors.
              </p>
            </div>
            {setups.length ? (
              <ul className="space-y-3">
                {setups.map(({ rubric, writing, current, previous }) => (
                  <li
                    key={rubric.id}
                    className="space-y-2 rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-slate-900">
                          {rubric.title}
                        </p>
                        <p className="break-all text-xs text-slate-500">
                          {rubric.rubricCode} v{rubric.versionNo} ·{" "}
                          {rubric.taskType.replaceAll("_", " ")}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          current
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : writing
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-slate-200 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {current
                          ? "AI grading"
                          : writing
                            ? "No AI configuration"
                            : "Graded by instructors"}
                      </span>
                    </div>
                    {current && (
                      <div className="rounded-lg bg-slate-50 px-3 py-2">
                        <p className="break-words text-sm font-semibold text-slate-800">
                          {describe(current)}
                        </p>
                        <p className="break-words text-xs text-slate-500">
                          {origin(current)}
                        </p>
                      </div>
                    )}
                    {previous.length > 0 && (
                      <details className="text-xs text-slate-600">
                        <summary className="cursor-pointer font-semibold">
                          Previous configurations ({previous.length})
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {previous.map((config) => (
                            <li key={config.id} className="break-words">
                              {describe(config)}
                              <span className="block text-slate-500">
                                {origin(config)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {writing && (
                      <button
                        type="button"
                        onClick={() => configure(rubric.id)}
                        aria-label={`${current ? "Change" : "Set up"} AI for ${rubric.title}`}
                        className="rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50"
                      >
                        {current ? "Change" : "Set up AI"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">
                No rubrics yet. Instructors publish them in Course authoring.
              </p>
            )}
          </section>

          <div ref={form} className="scroll-mt-20">
            <ConfigForm
              catalog={data.catalog}
              template={data.template}
              rubricId={rubricId}
              onRubric={setRubricId}
              busy={busy}
              run={run}
            />
          </div>
        </div>
      )}
    </AdminSection>
  );
}

function ConfigForm({
  catalog,
  template,
  rubricId,
  onRubric,
  busy,
  run,
}: {
  catalog: Catalog;
  template: Template;
  rubricId: string;
  onRubric: (id: string) => void;
  busy: boolean;
  run: AdminMutation;
}) {
  const setups = rubricSetups(catalog).filter((setup) => setup.writing);
  const configs = catalog.gradingConfigs;
  return (
    <ActionForm
      title="Configure AI grading"
      variant="admin"
      label="Save AI configuration"
      busy={busy}
      resetOnSuccess={false}
      submit={(data) =>
        run("POST", "/grading/configs", {
          rubricVersionId: data.get("rubricId"),
          provider: data.get("provider"),
          modelId: data.get("model"),
          promptCode: data.get("promptCode"),
          promptVersionNo: nextPromptVersion(
            configs,
            String(data.get("promptCode")),
          ),
          instructions: data.get("instructions"),
          outputSchemaJson: template.schema,
          settingsJson: { max_output_tokens: 4000 },
        })
      }
    >
      <label className="block text-sm font-medium text-slate-800">
        Writing rubric
        <select
          required
          name="rubricId"
          value={rubricId}
          onChange={(event) => onRubric(event.target.value)}
          className={`${selectField} mt-1`}
        >
          <option value="">Choose rubric</option>
          {setups.map(({ rubric }) => (
            <option key={rubric.id} value={rubric.id}>
              {rubric.title} ({rubric.rubricCode} v{rubric.versionNo})
            </option>
          ))}
        </select>
      </label>
      <ConfigFields
        // Another rubric or a saved configuration starts from its own defaults.
        key={`${rubricId}:${configs.length}`}
        configs={configs}
        current={setups.find((s) => s.rubric.id === rubricId)?.current}
        instructions={template.instructions}
      />
    </ActionForm>
  );
}

function ConfigFields({
  configs,
  current,
  instructions,
}: {
  configs: GradingConfig[];
  current?: GradingConfig;
  instructions: string;
}) {
  const [promptCode, setPromptCode] = useState(
    current?.promptVersion.promptCode ?? "",
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-800">
          Provider
          <select
            name="provider"
            defaultValue={current?.provider ?? "OPENAI"}
            className={`${selectField} mt-1`}
          >
            {Object.entries(PROVIDERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-800">
          Model ID
          <input
            required
            name="model"
            maxLength={120}
            defaultValue={current?.modelId}
            placeholder="e.g. gpt-4o-mini"
            className={`${field} mt-1`}
          />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-800">
        Prompt code
        <input
          required
          name="promptCode"
          maxLength={60}
          value={promptCode}
          onChange={(event) => setPromptCode(event.target.value)}
          placeholder="e.g. WRITING_TASK_2"
          className={`${field} mt-1`}
        />
        <span className="mt-1 block text-xs font-normal text-slate-500">
          Will be saved as version {nextPromptVersion(configs, promptCode)}.
        </span>
      </label>
      <label className="block text-sm font-medium text-slate-800">
        Assessment instructions
        <textarea
          required
          rows={8}
          name="instructions"
          defaultValue={instructions}
          className={`${field} mt-1`}
        />
        <span className="mt-1 block text-xs font-normal text-slate-500">
          Starts from the standard instructions
          {current ? ", not from the current configuration" : ""}.
        </span>
      </label>
      {current && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Saving replaces {describe(current)} for new submissions. Existing
          results are kept.
        </p>
      )}
    </>
  );
}
