# IELTS Evaluator Pro Documentation

Index of all project documentation by category. For local setup and demo accounts, see the [root README](../README.md). UI design tokens and rules live in [design-system/](../design-system/ielts-evaluator-pro/MASTER.md) (referenced by `frontend/src/index.css`).

| Folder | Contents |
|---|---|
| [proposal/](proposal/) | Project proposal and scope changes |
| [planning/](planning/) | Completion plan, ownership, and milestones |
| [guides/](guides/) | Demo, operations, and deployment guides |
| [architecture/](architecture/) | Backend architecture and module contracts |
| [database/](database/) | Data model, EERD, and schema notes |
| [evaluation/](evaluation/) | Evaluation protocol and benchmark results |
| [testing/](testing/) | Test reports and verification logs |
| [reports/](reports/) | LaTeX report sources |

## Proposal and Planning

- [proposal/proposal.md](proposal/proposal.md): updated proposal and target architecture.
- [planning/completion-plan.md](planning/completion-plan.md): CO3103 completion plan (23 Nov–13 Dec 2026).

## Guides

- [guides/mvp.md](guides/mvp.md): role-by-role demo script, AI config, worker setup, and current limits.
- [guides/deployment.md](guides/deployment.md): Docker Compose and Caddy (HTTPS) deployment; Azure for Students VM guide.
- [guides/demo-lessons.md](guides/demo-lessons.md): demo lesson seed and progress behaviour.

## Architecture and Data

- [architecture/core-modules.md](architecture/core-modules.md): `auth`, `courses`, `submissions`, `grading`, `reviews`, and `recommendations` integration notes.
- [database/database-business-description.md](database/database-business-description.md): business description of each table group.
- [database/schema-notes.md](database/schema-notes.md): Prisma schema boundaries and service/worker responsibilities.
- [database/eerd/data-dictionary.md](database/eerd/data-dictionary.md) and [database/eerd/data-model.pdf](database/eerd/data-model.pdf): EERD data dictionary and diagram.

## Evaluation and Testing

- [evaluation/evaluation.md](evaluation/evaluation.md): dev/holdout evaluation protocol, MAE, anchor validity, latency/tokens, and recommendation baselines.
- [evaluation/results/](evaluation/results/): live B3 results (`b3-results.md`) and synthetic pipeline smoke outputs (plumbing checks only, not accuracy evidence).
- [testing/mvp-checks-2026-10-30.md](testing/mvp-checks-2026-10-30.md): MVP verification log (30 Oct 2026).
- [testing/interim-student-checks.md](testing/interim-student-checks.md): student/auth flow checks for the Interim report.

## Reports

- [reports/interim/](reports/interim/): Interim report LaTeX sections (compile inside that folder so `figures/section4/` resolves).

## Conventions

- Use lowercase kebab-case for filenames.
- Place new docs in the matching category folder and add an entry here.
- Use relative links between repository docs.
