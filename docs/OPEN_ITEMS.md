# Open items after v0.6.0

These are the known loose ends. They are recorded here rather than created as GitHub issues, because
FASTER does not create issues or write to GitHub automatically. Reprioritize with the maintainer.

## Evidence and experiment blockers

| ID | Item | Status | Next action |
| --- | --- | --- | --- |
| R1 | Human confirmation of the 25 Django labels | Blocked on reviewer time | Review each label in `evaluations/pilot-django-2026-11-20.json`, set `humanConfirmed: true` only after checking, rerun `npm run evaluate`. |
| R2 | Choose one experiment target | Open | Use Django at the pinned commit or a new fixture; do not mix targets in one mode column. |
| R3 | Real provider usage records | Blocked on provider access | Run prompt-based and WebMCP-assisted sessions with the same model/settings; export usage JSON; import with `npm run import:ai`. |
| R4 | Prompt-vs-WebMCP comparison | Blocked on R1/R3 | Run the controlled experiment and build one quality-bearing mode record per mode. |
| R5 | Committed CodeCarbon browser measurement | Open | Run repeated batched measurements of the chosen browser workflow; document the browser-descendant boundary; commit only the summary. |
| R6 | Target-specific comparison variants | Design gap | The builder currently allows one record per mode; decide whether to replace the synthetic fixture record with the real target or add an explicit variant field. |
| R7 | Manual accessibility testing | Open | Test the resource panel and timing controls with keyboard, screen reader, 200% zoom, forced colors and reduced motion. |
| R8 | Live-network benchmark | Optional | Run `--live --repo <url>` separately; never compare it directly with fixture runs. |

## Deferred product phases

| ID | Item | Status |
| --- | --- | --- |
| R9 | Sustainability review-pack questions and resource-evidence discovery | Deferred (Phase 6) |
| R10 | Observational resource budgets | Deferred (Phase 7) |
| R11 | Tune My Repos portfolio aggregation | Deferred; sanitized export fields exist |
| R12 | Remote MCP/Cloudflare instrumentation | Deferred; no backend exists |

## Pre-existing review findings not addressed by this work

These were identified in the initial code review and remain valid hardening items. They are not
resource-accounting regressions.

| ID | Finding | Reference |
| --- | --- | --- |
| S1 | Saved-review validation still does not validate every nested shape (for example scope arrays, evidence labels and duplicate IDs). | `src/review-core.js`, `docs/SECURITY_AND_PRIVACY.md` |
| S2 | A discovery scan can render results for the values captured at submit while the form shows later edits; identity/scope inputs are not disabled during the scan. | `src/main.js` |
| S3 | Editing a rationale re-stamps `reviewedAt` and can mark an unchanged answer as human-reviewed. | `src/main.js`, `src/review-core.js` |
| S4 | Some WebMCP output-schema edge cases remain inconsistent (for example an unknown-question error shape). | `src/webmcp.js` |
| S5 | Unauthenticated GitHub API budget remains an operational limit; discussion retrieval is skipped when no document is selected, but there is no full budget preflight. | `src/github.js` |

## Release hygiene

| ID | Item | Status |
| --- | --- | --- |
| H1 | `data/app-meta.json` records `revision: "v0.6.0"`; tag pushed. | Done: commit `33e6410` tagged `v0.6.0` and pushed |
| H2 | Playwright is optional and not installed by `npm run check`; benchmark runs need a no-save install. | Documented |
| H3 | CodeCarbon output, `.tmp/`, and CLEER data stay out of git. | Enforced by `.gitignore` and docs |
| H4 | v0.6.0 Pages deployment failed: `upload-pages-artifact` succeeded, then `deploy-pages` found 0 artifacts; the live site is still the v0.3.0 build. | Open — run a fresh `pages.yml` workflow (not a job re-run); verify live `data/app-meta.json` reports `0.6.0`. See `docs/POST-RELEASE-REVIEW.md` |
