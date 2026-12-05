# B3 grading evaluation results

Generated 2026-12-05T09:17:17.986Z from 4 report(s). Aggregates only: no essay text, predictions or labels are included.

## Run configuration

| Run | Mode | Model | Prompt version | Prompt SHA-256 | Rubric | Dataset SHA-256 | Label type |
|---|---|---|---|---|---|---|---|
| holdout / proposed | LIVE_PROVIDER | gpt-6.2-sol | writing-clinic-demo-v1 | `f93bd519ea0c` | IELTS_TASK2_PARAPHRASED v1 | `a1cdf1396561` | PUBLIC_DATASET_BENCHMARK_NOT_EXPERT_VALIDATED |
| holdout / baseline | LIVE_PROVIDER | gpt-6.2-sol | writing-baseline-v1 | `6dcab7a38072` | IELTS_TASK2_PARAPHRASED v1 | `a1cdf1396561` | PUBLIC_DATASET_BENCHMARK_NOT_EXPERT_VALIDATED |
| dev / proposed | LIVE_PROVIDER | gpt-6.2-sol | writing-clinic-demo-v1 | `f93bd519ea0c` | IELTS_TASK2_PARAPHRASED v1 | `a1cdf1396561` | PUBLIC_DATASET_BENCHMARK_NOT_EXPERT_VALIDATED |
| dev / baseline | LIVE_PROVIDER | gpt-6.2-sol | writing-baseline-v1 | `6dcab7a38072` | IELTS_TASK2_PARAPHRASED v1 | `a1cdf1396561` | PUBLIC_DATASET_BENCHMARK_NOT_EXPERT_VALIDATED |

## Accuracy against dataset labels

| Run | Valid / attempted | MAE overall | MAE TR | MAE CC | MAE LR | MAE GRA | Exact | Within 0.5 | Within 1.0 | >1 band errors |
|---|---|---|---|---|---|---|---|---|---|---|
| holdout / proposed | 30 / 30 (100.0%) | 1.17 | 1.20 | 1.00 | 1.57 | 1.92 | 13.3% | 36.7% | 63.3% | 11 |
| holdout / baseline | 30 / 30 (100.0%) | 1.20 | 1.17 | 0.93 | 1.50 | 1.83 | 10.0% | 36.7% | 63.3% | 11 |
| dev / proposed | 20 / 20 (100.0%) | 1.38 | 1.52 | 1.32 | 1.50 | 2.10 | 0.0% | 25.0% | 55.0% | 9 |
| dev / baseline | 20 / 20 (100.0%) | 1.40 | 1.48 | 1.50 | 1.60 | 2.13 | 5.0% | 30.0% | 55.0% | 9 |

Bias is mean(predicted - label); negative means the model scores lower than the dataset. SD compares the spread of predicted and labelled overall bands on the same essays.

| Run | Bias overall | Bias TR | Bias CC | Bias LR | Bias GRA | SD predicted | SD labels |
|---|---|---|---|---|---|---|---|
| holdout / proposed | -0.37 | -0.07 | 0.20 | -0.43 | -1.12 | 0.52 | 1.48 |
| holdout / baseline | -0.57 | -0.30 | -0.17 | -0.60 | -1.30 | 0.67 | 1.48 |
| dev / proposed | -0.28 | -0.47 | 0.47 | -0.05 | -0.90 | 0.72 | 1.33 |
| dev / baseline | -0.55 | -0.68 | 0.25 | -0.45 | -1.13 | 0.84 | 1.33 |

## Evidence, reliability and cost drivers

| Run | Anchors valid / total | Anchor validity | Errors | Latency mean (s) | Latency p95 (s) | Input tokens | Output tokens | Rows without usage |
|---|---|---|---|---|---|---|---|---|
| holdout / proposed | 259 / 259 | 100.0% | none | 19.2 | 22.7 | 80118 | 49325 | 0 |
| holdout / baseline | 0 / 0 | n/a | none | 4.9 | 5.9 | 46518 | 10581 | 0 |
| dev / proposed | 165 / 165 | 100.0% | none | 18.7 | 22.1 | 53833 | 31701 | 0 |
| dev / baseline | 0 / 0 | n/a | none | 5.0 | 5.9 | 31433 | 7111 | 0 |

## Limitations reported by the runner

- MAE excludes failed/invalid outputs; read validCoverage alongside it.
- Quote validity checks existence, not pedagogical correctness.
- No learning improvement, teacher effort or calibrated mastery claim follows from these metrics.
- Labels come from a third-party public dataset and were not re-rated by qualified examiners for this study.
## Interpretation (written by the team, 2026-12-05)

Setup: 30 holdout essays (6 per overall-band stratum, one per question) from the Writing9 public dataset, model `gpt-6.2-sol` via the Responses API with strict Structured Outputs, prompts frozen before the holdout run, one request per essay and no retries. The 20-essay dev split was run with the same frozen prompts and was not used to tune them.

1. **Accuracy target not met against these labels.** Holdout MAE overall is 1.17 (proposed) and 1.20 (baseline), well above the proposal's 0.5 target; 63.3% of essays fall within one band for both pipelines and 11/30 differ by more than one band.
2. **No meaningful accuracy difference between pipelines.** The 0.03 MAE gap on 30 essays is far smaller than the essay-to-essay variation and should be read as "no detectable difference", not as an improvement. Bias is slightly smaller for the proposed pipeline (-0.37 vs -0.57 overall).
3. **Both pipelines compress the scale.** Predicted overall bands have SD 0.52-0.67 versus 1.48 for the labels: the model rarely gives very low or very high bands, so most large errors are at the extremes. Grammatical Range has the largest error and bias (about -1.1 to -1.3); the dataset's GRA labels are whole bands with a high mean (6.5).
4. **Label quality limits the conclusion.** The dataset card does not identify the scorer and its feedback fields are named `gpt_*`; 847 of 8,049 essays (10.5%) were excluded because their overall band did not match the rounded mean of their own criteria, and some retained essays have unusual profiles (e.g. TR 9 with CC 4). MAE here measures agreement with another, unverified scorer, not with certified examiners.
5. **What the proposed pipeline adds is verifiable evidence, not accuracy.** It produced 259 evidence quotations on the holdout, all of which exist verbatim in the cited paragraph (100% anchor validity); the baseline produces none. This supports the design choice that AI output is a provisional, evidence-linked draft for instructor confirmation (quality gate, instructor review, appeal and correction review) rather than an official score. Anchor validity does not show that a finding is pedagogically correct.
6. **Cost and latency.** The proposed pipeline is about 4x slower (mean 19.2 s, p95 22.7 s vs 4.9 s / 5.9 s) and uses about 3x more tokens. At the published `gpt-6.2-sol` standard price on 2026-12-05 ($2 input / $10 output per 1M tokens) this is roughly USD 22 per 1,000 essays for the proposed pipeline and USD 7 for the baseline; the whole evaluation including trial runs used 224,790 input and 105,171 output tokens (about USD 1.50). Check billing data for the exact amount.

Threats to validity: small sample (30 holdout essays), a single model and run, unverified third-party labels, a team-written paraphrased rubric, and no human review of finding correctness. No claim about learning gains, teacher effort or calibrated mastery follows from these results.
