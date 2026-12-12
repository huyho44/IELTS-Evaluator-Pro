import type { Catalog } from "../management/managementApi";

export type Rubric = Catalog["rubrics"][number];
export type GradingConfig = Catalog["gradingConfigs"][number];

// The server grades with the newest configuration of a rubric; older ones stay
// for results that were produced with them. Only Writing rubrics can use AI,
// and those still without a configuration come first.
export function rubricSetups({
  rubrics,
  gradingConfigs,
}: Pick<Catalog, "rubrics" | "gradingConfigs">) {
  const setups = rubrics.map((rubric) => {
    const [current, ...previous] = gradingConfigs
      .filter((config) => config.rubricVersionId === rubric.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      rubric,
      writing: rubric.taskType.startsWith("WRITING"),
      current: current as GradingConfig | undefined,
      previous,
    };
  });
  const rank = (setup: (typeof setups)[number]) =>
    !setup.writing ? 2 : setup.current ? 1 : 0;
  return setups.sort((a, b) => rank(a) - rank(b));
}

// A prompt code and version can be saved only once.
export function nextPromptVersion(configs: GradingConfig[], code: string) {
  return (
    Math.max(
      0,
      ...configs
        .filter((config) => config.promptVersion.promptCode === code.trim())
        .map((config) => config.promptVersion.versionNo),
    ) + 1
  );
}
