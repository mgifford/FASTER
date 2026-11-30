# Post-release process review — v0.6.0

Date: 2026-12-01

Scope: release commit `33e6410`, tag `v0.6.0`, GitHub Pages run `45727607853`, and the documentation
state left after the release. This was a read-only audit plus documentation corrections; no product
code, review logic, evidence handling or test behaviour changed.

## Why this review

The session started as a project status request. The repository looked healthy from the inside: a
clean tree, a green suite and a pushed tag. Checking the deployment exposed a gap local checks could
not see — CI passed but the release was never published. This file records what was found, what was
corrected, and what remains.

## What was checked

| Check | Result |
| --- | --- |
| `git status` / `git log` | `main` clean and equal to `origin/main`; HEAD `33e6410` |
| Tags | `v0.3.0` and `v0.6.0` annotated and present on the remote |
| `npm run check` | PASS; both packs valid; 116/116 tests |
| `npm run evaluate` | 25 AI-assisted labels; 20 candidates; 70.0% precision / 73.7% recall |
| Local browser smoke (HEAD over HTTP) | Page loads; no application console errors (missing local `favicon.ico` only) |
| Pages run `45727607853` | Check job success; deploy job failure |
| Live site | HTTP 200, but last modified 2026-11-20 and no `data/app-meta.json` |

## Finding P1 — tagged but not deployed

The deploy job uploaded the `github-pages` artifact successfully (231,385 bytes, artifact ID
`15075411810`). In the same job, `deploy-pages@v5` then reported `Found 0 artifact(s)` and "No
artifacts named `github-pages` were found for this workflow run". The action's own error text
recommends re-running later, which points to an artifact-indexing race rather than a build defect.

Consequences:

- `https://mgifford.github.io/FASTER/` still serves the 2026-11-20 build of `b51b477` (v0.3.0).
- `data/app-meta.json`, added in v0.6.0, returns the Pages 404 page.
- The tagged source is correct and tested; only publication failed.

Disposition: tracked as H4 in [`OPEN_ITEMS.md`](OPEN_ITEMS.md). Trigger a **fresh** workflow run
(`gh workflow run pages.yml`) or merge a follow-up commit, then verify that the live
`data/app-meta.json` reports `0.6.0`. Do not re-run the failed job: its `github-pages` artifact
already exists, and the earlier v0.5 lesson showed that a rerun can produce "multiple artifacts".
A fresh run also gives the artifact API a clean run to index.

## Documentation drift found and fixed

| ID | Drift | Correction |
| --- | --- | --- |
| D1 | [`HANDOFF.md`](../HANDOFF.md) described the release as uncommitted and asked to tag it later | Snapshot records the commit/tag and pending deployment; rollback text rewritten |
| D2 | [`README.md`](../README.md) called Phase 4 the "next" resource work | Phase 4 is recorded as implemented; Phase 5 is next |
| D3 | [`OPEN_ITEMS.md`](OPEN_ITEMS.md) H1 still said "tag after verification" | Marked done; tag is pushed |
| D4 | [`QA_REPORT.md`](QA_REPORT.md) was titled v0.3.0 although it contains v0.6.0 verification | Title and dates now cover both; release check appended |
| D5 | The release checklist stopped at "publish" without verifying the deployment | Checklist now requires a fresh run and a live revision check |

## Reflection: what worked

1. **Static-first and no install.** `npm run check` runs on a clean checkout and reproduces 116/116.
2. **The quality baseline is stable.** The Django pilot still evaluates to 70.0% / 73.7%, so the
   recorded quality claim is reproducible.
3. **Version metadata is consistent.** `package.json`, `data/app-meta.json` and the tag agree.
4. **The CI gate did its job.** A green check was required before deploy; the failure was in
   publication, not in the code or tests.
5. **A read-only audit found the issue quickly.** One API query and one live fetch exposed what the
   green checkmark hid.

## Reflection: what the process missed

- **"Tagged and pushed" was treated as "released".** Nothing verified the deployed revision.
- **The handoff was written before the commit existed.** It still said "uncommitted" after the
  release commit and tag were pushed.
- **Transient infrastructure was not retried or watched.** The failed run sat unnoticed for five
  days.
- **Hand-maintained phase and count statements drift.** The README and OPEN_ITEMS both aged out of
  the actual release; commands, not prose, should remain the source for counts.
- **Deployment logs need authentication.** Without `gh`, the failure looked opaque; the real message
  only appeared after authenticated log retrieval.

## Process changes adopted

- A release is complete only when the live site serves the tagged revision, not when CI is green.
- Prefer a fresh Pages run; re-running a job with an existing `github-pages` artifact can fail.
- Re-read the handoff and open-items text against `git log`, tags and the live site before closing a
  release.
- Keep post-release findings in this file and link them from the handoff.

## Remaining work

- P1: publish v0.6.0 with a fresh Pages run and verify the live revision.
- R1/R3/R4/R5/R7 in [`OPEN_ITEMS.md`](OPEN_ITEMS.md) are unchanged.
