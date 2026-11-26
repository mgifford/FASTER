# Copy this into your coding AI

> Historical implementation prompt. For the current v0.6.0 state, see `HANDOFF.md`.

Extend the attached Repository Review Assistant ZIP in small tested phases.

**Read first:** `START_HERE.md`, `README.md`, `AGENTS.md`, and the complete `docs/IMPLEMENTATION_PROMPT.md`. Then read its linked architecture, data model, AI/WebMCP, governance, security, UX and validation documentation.

**The change in direction is explicit:** start with any public GitHub repository, not W3C. The default is the general cross-cutting review pack. W3C FAST, other formal horizontal-review resources and experimental sustainability questions are optional modules, not hardwired core logic.

Preserve the existing static site, pack registry, GitHub source retrieval, SHA-pinned evidence links, issue/PR sampling, human decisions, JSON/Markdown exports, optional manual AI proposal import, and feature-detected read-only WebMCP tools. Do not require a paid model, remote MCP server or new JS framework to use the tool.

Begin with **Phase 0 and Phase 1**, which audit the baseline and improve repository/document discovery. Use a **non-W3C open-source repository** for the first real pilot. Then measure evidence quality against human-labeled source passages. Run `npm run check` before and after modifications. Avoid unsupported certainty: issue comments and keyword matches are not conformance, missing evidence is not failure, and an AI suggestion is not an approved finding.

For every milestone, document all changes, omissions, reasons, test results, known limitations and what remains to build. Stop after completing the first tested milestone rather than jumping ahead to MCP deployment, official W3C questionnaire ingestion or GitHub write-back.
