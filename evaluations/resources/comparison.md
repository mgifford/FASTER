# Five-mode resource and quality comparison

Generated: 2026-11-25T20:23:56.470Z

Status: **partial**. `unavailable` means no compatible measurement exists; it is not zero.

| Metric | Manual review | Deterministic FASTER | AI prompt | WebMCP-assisted | Local AI |
| --- | --- | --- | --- | --- | --- |
| Evidence precision | unavailable | unavailable | unavailable | unavailable | unavailable |
| Evidence recall | unavailable | unavailable | unavailable | unavailable | unavailable |
| Human-verified decisions | unavailable | 0 | unavailable | unavailable | unavailable |
| Invalid citations | unavailable | unavailable | unavailable | unavailable | unavailable |
| Unsupported conclusions | unavailable | unavailable | unavailable | unavailable | unavailable |
| Human review time | unavailable | unavailable | unavailable | unavailable | unavailable |
| GitHub API requests | unavailable | 9 | unavailable | unavailable | unavailable |
| AI requests | unavailable | 0 | unavailable | unavailable | unavailable |
| Uncached input tokens | unavailable | unavailable | unavailable | unavailable | unavailable |
| Cache-creation tokens | unavailable | unavailable | unavailable | unavailable | unavailable |
| Cache-read tokens | unavailable | unavailable | unavailable | unavailable | unavailable |
| Output tokens | unavailable | unavailable | unavailable | unavailable | unavailable |
| Local energy | unavailable | unavailable | unavailable | unavailable | unavailable |
| Remote inference energy | unavailable | unavailable | unavailable | unavailable | unavailable |
| Energy per verified decision | unavailable | unavailable | unavailable | unavailable | unavailable |
| Measurement coverage | unavailable | deterministic-workflow-only | unavailable | unavailable | unavailable |

## Mode states

- **Manual review**: unavailable; quality labels: unavailable; target: no target.
- **Deterministic FASTER**: partial; quality labels: unavailable; target: https://github.com/faster-benchmark/fixture @ 111111111111.
- **AI prompt**: unavailable; quality labels: unavailable; target: no target.
- **WebMCP-assisted**: unavailable; quality labels: unavailable; target: no target.
- **Local AI**: unavailable; quality labels: unavailable; target: no target.

## Limitations

- Modes with no record are shown as unavailable; unavailable is not zero.
- AI-assisted labels remain unconfirmed until a human confirms them; their precision/recall cells are not measured human evidence.
- No value is inferred from wall-clock time, GitHub requests, prompt bytes or WebMCP response bytes.
- Local computing energy and remote inference energy are separate; neither is added to the other.
- The preserved 0.3.0 Django baseline is a separate reference target (c67d872765e05ebd009fadf7de8d834b01bae9e4) and is not merged into these columns.

## Reference baseline

Preserved 0.3.0 quality baseline (different target): https://github.com/django/django @ c67d872765e05ebd009fadf7de8d834b01bae9e4. It is not merged into the mode columns.
