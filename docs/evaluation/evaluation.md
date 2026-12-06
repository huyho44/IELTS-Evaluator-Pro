# Writing Clinic evaluation protocol

The repository supplies reproducible evaluation tooling, not expert labels or evidence that AI meets the proposed accuracy target. The included tiny essays, scores and recommendation IDs are explicitly **synthetic smoke fixtures**. They test plumbing only. Do not put their output in an accuracy table or use them to claim band improvement.

Run commands below from `backend`. The runner does not connect to PostgreSQL or change learner records. Offline mode never calls an AI provider. Output files are created without overwriting existing files; add `--overwrite` only when intentional.

## 1. Verify the offline pipeline

```powershell
npx tsx scripts/evaluate-writing.ts --dataset src/evaluation/fixtures/synthetic-writing.jsonl --predictions src/evaluation/fixtures/synthetic-predictions.jsonl --split dev --allow-synthetic --output synthetic-dev-report.json
npx tsx scripts/evaluate-writing.ts --dataset src/evaluation/fixtures/synthetic-writing.jsonl --predictions src/evaluation/fixtures/synthetic-predictions.jsonl --split holdout --allow-synthetic --output synthetic-holdout-report.json
npx tsx scripts/evaluate-writing.ts --recommendations src/evaluation/fixtures/synthetic-recommendations.jsonl --output synthetic-policy-comparison.json
npx vitest run src/evaluation
```

The report must identify `SYNTHETIC_SMOKE_TEST_NOT_ACCURACY_EVIDENCE`. Missing usage/latency and evidence with no anchors are reported as unknown or null, not as measured zeros or perfect validity.

## 2. Prepare independent labels

Use UTF-8 JSONL (one object per line) or a JSON array. Replace every placeholder with actual study data; the following is a template, not a valid labeled example:

```json
{
  "id": "unique-essay-id",
  "split": "holdout",
  "opportunityGroup": "same-original-prompt-and-revisions-group",
  "labelSource": "expert",
  "raterId": "pseudonymous-rater-id",
  "task": "actual Task 2 question",
  "text": "actual consented essay",
  "labels": {
    "overall": "REPLACE_WITH_NUMERIC_EXPERT_BAND",
    "criteria": {
      "TR": "REPLACE",
      "CC": "REPLACE",
      "LR": "REPLACE",
      "GRA": "REPLACE"
    }
  }
}
```

`labelSource` is one of:

- `expert`: independent qualified raters; `raterId` is required.
- `public-dataset`: band labels taken from a third-party public dataset that the team has not re-rated. No `raterId`. Reports are labelled `PUBLIC_DATASET_BENCHMARK_NOT_EXPERT_VALIDATED`; never describe these labels as expert judgments. Record the dataset name, URL, licence and download date.
- `synthetic`: plumbing fixtures only; requires `--allow-synthetic`.

One report may contain only one label source. Expert and public-dataset runs both require `--rubric` with `isDemo:false`.

Record the rubric/version used by independent qualified raters, agreement/adjudication procedure, provenance/permission to use the essays, and inclusion criteria in the study report. Keep revisions of one opportunity in one split. The loader rejects duplicate IDs and any `opportunityGroup` appearing in both dev and holdout. It cannot detect deliberately mislabeled groups; audit the source dataset too. Do not use held-out labels or examples to tune prompts. Freeze model, prompt and rubric versions before running holdout. A small initial 20–30 essay set and MAE <=0.5 remain a proposed target, not an achieved guarantee.

Provide the actual rater rubric as JSON with `code`, positive integer `versionNo`, `isDemo:false`, and exactly four `criteria`: `code` (TR/CC/LR/GRA), `name`, `definition`, positive `weight`, `maxScore:9`, and optionally `bandDescriptors`. The supplied demo teaching rubric is refused for expert-label evaluation. Do not set `isDemo:false` merely to bypass this check; attach the reviewed scoring specification used by the raters. Protect all essay/label/context files and keep them out of Git.

### Public dataset used for B3 (Writing9)

Source: [chillies/ielts-writing-task2-essays](https://huggingface.co/datasets/chillies/ielts-writing-task2-essays), CC-BY-4.0, essays and labels originating from Writing9 (credit the source). The dataset card does not say who assigned the band scores and its feedback fields are named `gpt_*`, so the labels must be reported as unverified third-party, possibly automated, scores: MAE against them measures agreement with that scorer, not with certified examiners. Lexical Resource and Grammatical Range labels are whole bands only.

Rebuild the private files (needs Python with `pandas` and `pyarrow` once, to read the parquet file):

```powershell
mkdir private/raw
curl.exe -L -o private/raw/writing9-train.parquet https://huggingface.co/datasets/chillies/ielts-writing-task2-essays/resolve/main/data/train-00000-of-00001.parquet
python -c "import pandas as pd; pd.read_parquet('private/raw/writing9-train.parquet').drop(columns=['gpt_advices','gpt_positive_highlights']).to_json('private/raw/writing9.jsonl', orient='records', lines=True, force_ascii=False)"
npx tsx scripts/prepare-public-dataset.ts --input private/raw/writing9.jsonl --output private/essays.jsonl
```

`prepare-public-dataset.ts` (logic in `src/evaluation/public-dataset.ts`) is deterministic for a given seed. It excludes essays whose overall band is not the rounded mean of the four criteria (same rounding as the backend validator) and essays outside 150–600 words, groups essays by normalised question so dev and holdout never share a prompt, and takes one essay per question with equal quotas per overall-band stratum (<5, 5–5.5, 6–6.5, 7–7.5, ≥8): 6 per stratum for holdout (30) and 4 for dev (20). It writes `private/essays.manifest.json` with the source, hashes, seed, exclusion counts and band distribution for the report.

The rubric for this run is `src/evaluation/rubrics/ielts-task2-paraphrased-v1.json`: a team-written paraphrase of the public Task 2 band descriptors (`isDemo:false`), not the official text.

## 3. Evaluate saved outputs or a configured provider

Prepare provider contexts before collecting external outputs. These contain student text, but deliberately exclude expert labels, split and rater metadata:

```powershell
npx tsx scripts/evaluate-writing.ts --dataset private/essays.jsonl --rubric private/rater-rubric.json --split dev --prepare-contexts --output private/dev-contexts.json
```

Saved prediction JSONL uses `{ "id": "essay-id", "assessment": { "summary": "...", "criteria": [...], "findings": [...] } }`. Preserve the paragraph IDs in prepared contexts. Optional measured fields: `latencyMs`, `providerRequestId`, `inputTokens`, `outputTokens`; use `errorCode` for failed requests. Missing predictions count as failures rather than shrinking the denominator.

```powershell
npx tsx scripts/evaluate-writing.ts --dataset private/essays.jsonl --rubric private/rater-rubric.json --predictions private/predictions.jsonl --split holdout --output private/holdout-report.json
```

Only `--live` invokes the configured provider and may incur charges. Configure the server-side provider credentials described in the setup guide and supply the exact supported model name; no model is invented by the runner. No live request has been made as part of the included smoke tests.

```powershell
npx tsx scripts/evaluate-writing.ts --dataset private/essays.jsonl --rubric private/rater-rubric.json --split dev --live --provider OPENAI --model YOUR_CONFIGURED_MODEL --max-items 30 --output private/live-dev-report.json
```

### Baseline vs proposed pipeline

`--pipeline proposed` (default) sends `WRITING_INSTRUCTIONS` with the full rubric (definitions and band descriptors) and requires evidence-anchored findings. `--pipeline baseline` sends `BASELINE_INSTRUCTIONS` with criterion names only and asks for an empty findings array. Both use the same model, JSON schema, provider safety suffix and backend validator, so MAE and coverage are directly comparable; anchor validity is meaningful only for the proposed pipeline. Each report records `pipeline`, `promptVersion` and `promptSha256`. Freeze both prompts before the holdout run:

```powershell
npx tsx scripts/evaluate-writing.ts --dataset private/essays.jsonl --rubric private/rater-rubric.json --split holdout --live --provider OPENAI --model YOUR_CONFIGURED_MODEL --pipeline proposed --max-items 30 --output private/holdout-proposed.json
npx tsx scripts/evaluate-writing.ts --dataset private/essays.jsonl --rubric private/rater-rubric.json --split holdout --live --provider OPENAI --model YOUR_CONFIGURED_MODEL --pipeline baseline --max-items 30 --output private/holdout-baseline.json
```

Summarise the reports into a committable table (aggregates only: MAE, exact/within-0.5/within-1 agreement, signed bias, spread, anchor validity, errors, latency, tokens; no essay text, predictions or labels):

```powershell
npx tsx scripts/summarize-evaluation.ts --dataset private/essays.jsonl --output ../docs/evaluation/results/b3-results.md private/live-holdout-proposed.json private/live-holdout-baseline.json
```

`JSON_HTTP` is also supported through `GRADING_PROVIDER_URL`. One request is made per selected essay; failed requests are recorded and not silently retried. A default cap of 50 live items limits accidental large runs. The backend's normal grading worker has its own retry policy; report this methodological difference.

Outputs include MAE per criterion and overall; large errors >1 overall band; attempted/valid/invalid coverage; exact-quote anchor validity; mean/p95 latency when measured; token counts and missing-usage counts. Each response is passed through the same backend assessment validator. MAE includes only valid outputs, so always report failure coverage alongside MAE. Anchor existence does not establish that a finding is pedagogically correct. Expert review of finding relevance/correctness and teacher effort needs a separate recorded study. Dollar costs require the actual provider pricing and billing data; token counts alone do not invent a cost.

## 4. Compare recommendation policies

Export one JSONL record per learner with `learnerId`, `criterionScores`, `candidates`, and `proposedIds`. Each candidate has `id`, curriculum `position`, mapped `criteria`, and `eligible` from the same current access/publication/prerequisite/time/quota snapshot. `proposedIds` must be actual recommendation IDs exported from the implemented policy, not hand-picked favorable recommendations. Optional `expertRelevantIds` contains external relevance judgments collected independently.

Export the records from the database instead of writing them by hand. The exporter is read-only: for each learner it takes the latest `RecommendationRun` created by the implemented policy, uses its stored items (rank order) as `proposedIds`, marks a candidate `eligible` only if it appears in that run's `candidateSnapshotJson`, and uses the criterion scores of the latest current, published accepted assessment released before the run. Learners without such a result are listed as skipped. Skills are mapped to criteria by the documented `SKILL_CRITERIA` table in `src/evaluation/recommendation-export.ts` (position/development → TR, progression/reference → CC, collocation → LR, sentence-control → GRA), because the schema has no skill-to-criterion link. `position` is the item's position inside its course, so items of different courses can share a position (ties use the item ID).

```powershell
npm run export:recommendations -- --output private/recommendations.jsonl
npx tsx scripts/evaluate-writing.ts --recommendations private/recommendations.jsonl --output private/policy-comparison.json
```

To add relevance labels, a team member acting as instructor reviews each learner's scores and candidate titles **before** looking at any policy output, then adds `"expertRelevantIds": [...]` to that learner's line. Report who judged and that this is a single, non-expert judge.

The runner computes two explicit baselines: (1) first three eligible items by fixed curriculum order; (2) first eligible items mapped to the lowest criterion, with deterministic TR/CC/LR/GRA tie breaking. The latter intentionally uses coarse criterion bands, unlike the evidence-based proposed policy. It reports choices/explanations, overlap, invalid proposed targets and relevance precision only when labels are supplied. No improvement/completion probabilities or learning gains are simulated. The synthetic example hand-picks different proposed IDs solely to test report formatting; it does not demonstrate that the real policy differentiates learners.

## Acceptance evidence still requiring external work

- Collect and review real expert labels, freeze development and held-out groups, and run a paid provider only with configured credentials.
- Report AI accuracy before teacher review separately from accepted teacher decisions; compare the same model/rubric under a declared simple structured-prompt baseline.
- Collect teacher judgments of finding correctness and recommendation relevance; measure actual review time/errors found with a declared control and budget.
- Run the Task 2 -> accepted observations -> targeted practice -> revision -> independent new-topic transfer scenario with actual participants if making a learning claim.
- Preserve logs/report artifacts and document failures, model/prompt versions, sample limitations and any excluded responses. Passing synthetic tests or a UI demonstration alone does not satisfy experimental evaluation.
