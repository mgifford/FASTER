/** Human-readable resource sections. Values are rendered as unavailable, never as zero. */

const number = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const fixed = (value, digits = 3) => number(value) == null ? 'unavailable' : Number(value).toFixed(digits);
const bytes = value => {
  const n = number(value);
  if (n == null) return 'unavailable';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

export function resourceSummaryMarkdown(resource) {
  if (!resource || typeof resource !== 'object') return null;
  const summary = resource.summary || {};
  const github = summary.github || {};
  const evidence = summary.evidence || {};
  const webmcp = summary.webmcp || {};
  const prompts = summary.prompts || {};
  const ai = summary.ai || {};
  const local = summary.local || {};
  const tokens = ai.token_sums || {};
  const lines = [
    '## Resource accounting',
    '',
    '> Metadata-only observations. Counters and wall-clock durations are not energy measurements. Missing values are shown as unavailable, not zero.',
    '',
    `- Review ID: ${resource.review_id || 'not recorded'}`,
    `- Execution ID: ${resource.review_execution_id || 'not recorded'}`,
    `- Method: ${resource.method || 'not recorded'}`,
    `- Application: ${resource.app?.version || 'unknown'} (${resource.app?.revision || 'revision not recorded'})`,
    `- GitHub API requests: ${number(github.requests) ?? 'unavailable'}`,
    `- GitHub response bytes (where reported): ${bytes(github.response_bytes)}`,
    `- Cache hits / misses: ${number(github.cache_hits) ?? 0} / ${number(github.cache_misses) ?? 0}`,
    `- Documents discovered / retrieved / skipped: ${number(evidence.discovered) ?? number(summary.retrieval?.documents_discovered) ?? 'unavailable'} / ${number(evidence.documents) ?? number(summary.retrieval?.documents_retrieved) ?? 'unavailable'} / ${number(summary.retrieval?.documents_skipped) ?? 'unavailable'}`,
    `- Documents processed: ${number(evidence.documents) ?? 'unavailable'}; bytes: ${bytes(evidence.document_bytes)}`,
    `- Issues / PRs retrieved: ${number(summary.retrieval?.issues_retrieved) ?? 0} / ${number(summary.retrieval?.pull_requests_retrieved) ?? 0}`,
    `- Evidence candidates: ${number(evidence.candidates) ?? 'unavailable'}; duplicates removed: ${number(evidence.duplicates_removed) ?? 'unavailable'}`,
    `- Evidence processing duration: ${fixed(evidence.duration_ms, 1)} ms (wall clock, not CPU time)`,
    `- WebMCP invocations: ${number(webmcp.invocations) ?? 0}; repeated reads: ${number(webmcp.repeated_reads) ?? 0}; failures: ${number(webmcp.failures) ?? 0}`,
    `- Exports (JSON / Markdown / resource): ${summary.exports?.json || 0} / ${summary.exports?.markdown || 0} / ${summary.exports?.resource || 0}; ${bytes(summary.exports?.bytes)}`,
    `- AI prompts generated / downloaded: ${number(prompts.generated) ?? 0} / ${number(prompts.downloaded) ?? 0}`,
    `- Imported AI usage records: ${number(ai.events) ?? 0}`,
    `- Uncached input tokens: ${number(tokens.uncached_input) ?? 'unavailable'}`,
    `- Cache-creation tokens: ${number(tokens.cache_creation) ?? 'unavailable'}`,
    `- Cache-read tokens: ${number(tokens.cache_read) ?? 'unavailable'}`,
    `- Output tokens: ${number(tokens.output) ?? 'unavailable'}`,
    `- Reasoning tokens: ${number(tokens.reasoning) ?? 'unavailable'}`,
    `- Remote inference energy: ${resource.estimate?.energy_wh?.mean != null ? `${fixed(resource.estimate.energy_wh.mean)} Wh (${resource.estimate.method || 'method not recorded'})` : 'unavailable or not estimated'}`,
    `- Estimation dataset: ${resource.estimate?.dataset ? `${resource.estimate.dataset.schema_version || 'unknown version'}; ${resource.estimate.dataset.methodology?.engine || resource.estimate.dataset.methodology?.name || 'methodology not recorded'}; license ${resource.estimate.dataset.license || 'not recorded'}` : 'not imported'}`,
    `- Estimation coverage: ${resource.estimate?.coverage?.coverage != null ? `${Math.round(resource.estimate.coverage.coverage * 100)}% of counted AI records` : 'unavailable'}`,
    `- Estimation status: ${resource.estimate?.status || 'not estimated'}`,
    `- Local CodeCarbon energy: ${fixed(local.energy_wh)} Wh; operational emissions: ${fixed(local.carbon_gco2e)} gCO2e`,
    `- Local measurement boundary: ${[...new Set(Object.keys(local.boundaries || {}))].join(', ') || 'not recorded'}`
  ];
  lines.push('');
  lines.push('### Measurement limitations');
  const notes = [
    ...(resource.quality?.notes || []),
    ...(resource.estimate?.coverage?.coverage != null && resource.estimate.coverage.coverage < 1
      ? [`The energy estimate covers ${Math.round(resource.estimate.coverage.coverage * 100)}% of counted AI records; it is not a total for the review.`]
      : []),
    ...(resource.estimate?.reason ? [resource.estimate.reason] : []),
    ...(local.energy_wh == null ? ['No local CodeCarbon measurement is bound to this execution.'] : []),
    ...(ai.events ? [] : ['No imported AI provider usage is bound to this execution.'])
  ];
  lines.push(...(notes.length ? notes.map(note => `- ${note}`) : ['- No additional limitations were recorded.']));
  return lines.join('\n');
}
