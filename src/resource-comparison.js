/**
 * Build an explicit, non-fabricated comparison across review modes.
 *
 * A missing measurement is `null` and displayed as `unavailable`. Wall-clock
 * observations are never converted into energy, and AI-assisted labels keep a
 * separate quality state until a human confirms them.
 */

export const COMPARISON_SCHEMA_VERSION = '1.0.0';

export const REVIEW_MODES = Object.freeze([
  { id: 'manual', label: 'Manual review' },
  { id: 'deterministic-faster', label: 'Deterministic FASTER' },
  { id: 'prompt-based-ai', label: 'AI prompt' },
  { id: 'webmcp-assisted', label: 'WebMCP-assisted' },
  { id: 'local-ai', label: 'Local AI' }
]);
const MODE_IDS = new Set(REVIEW_MODES.map(mode => mode.id));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export function validateModeRecord(record) {
  if (!isObject(record)) throw new Error('Mode record must be an object.');
  if (record.schema_version !== COMPARISON_SCHEMA_VERSION) throw new Error('Unsupported mode record schema version.');
  if (!MODE_IDS.has(record.mode)) throw new Error(`Unknown review mode: ${record.mode}`);
  if (!isObject(record.target) || typeof record.target.repository !== 'string' || typeof record.target.commit_sha !== 'string') throw new Error('Mode record needs a repository and commit target.');
  if (!isObject(record.quality)) throw new Error('Mode record needs quality metadata.');
  if (!isObject(record.outcomes)) throw new Error('Mode record needs outcome metadata.');
  if (!isObject(record.resources)) throw new Error('Mode record needs resource metadata.');
  return record;
}

export function blankModeRecord(id) {
  const mode = REVIEW_MODES.find(item => item.id === id);
  if (!mode) throw new Error(`Unknown review mode: ${id}`);
  return {
    schema_version: COMPARISON_SCHEMA_VERSION,
    mode: id,
    label: mode.label,
    state: 'unavailable',
    target: null,
    quality: {
      precision: null, recall: null, labels: null, relevant: null, found: null, missed: null,
      false_positives: null, invalid_citations: null, unsupported_conclusions: null,
      misleading_citations: null, contradictory_candidates: null,
      label_status: 'unavailable', human_confirmed: false
    },
    outcomes: {
      questions: null, human_reviewed: null, unresolved: null, completeness: null,
      proposals_imported: null, proposals_accepted: null, proposals_differing: null,
      proposals_pending: null, human_review_time_ms: null, human_review_basis: null
    },
    resources: {
      github_requests: null, documents_retrieved: null, evidence_candidates: null,
      evidence_processing_ms: null, workflow_steps_ms: null, ai_requests: null,
      tokens: null, remote_inference_energy_wh: null, local_energy_wh: null,
      measurement_coverage: 'unavailable'
    },
    functional_units: { energy_per_human_verified_decision_wh: null, basis: 'unavailable', coverage: null },
    source: null,
    limitations: ['No measurement record exists for this mode.']
  };
}

export function modeRecordFromBenchmark(benchmark) {
  if (!isObject(benchmark) || benchmark.schema_version !== '1.0.0') throw new Error('Expected a browser benchmark report.');
  const telemetry = benchmark.telemetry || {};
  const steps = Object.fromEntries(Object.entries(benchmark.steps || {}).map(([key, value]) => [key, num(value?.median_ms)]));
  return {
    schema_version: COMPARISON_SCHEMA_VERSION,
    mode: 'deterministic-faster',
    label: 'Deterministic FASTER',
    state: 'partial',
    target: {
      repository: benchmark.target?.repository || null,
      commit_sha: benchmark.target?.fixture?.commit_sha || null,
      pack: benchmark.target?.pack || null,
      fixture: benchmark.target?.fixture || null
    },
    quality: {
      precision: null, recall: null, labels: null, relevant: null, found: null, missed: null,
      false_positives: null, invalid_citations: null, unsupported_conclusions: null,
      misleading_citations: null, contradictory_candidates: null,
      label_status: 'unavailable', human_confirmed: false
    },
    outcomes: {
      questions: benchmark.review_metrics?.questions ?? null,
      human_reviewed: benchmark.review_metrics?.human_reviewed ?? null,
      unresolved: null,
      completeness: benchmark.review_metrics?.human_reviewed != null && benchmark.review_metrics?.questions
        ? benchmark.review_metrics.human_reviewed / benchmark.review_metrics.questions : null,
      proposals_imported: benchmark.review_metrics?.ai_proposals ?? null,
      proposals_accepted: null, proposals_differing: null, proposals_pending: null,
      human_review_time_ms: null, human_review_basis: null
    },
    resources: {
      github_requests: num(telemetry.github_requests),
      documents_retrieved: num(telemetry.documents_retrieved),
      evidence_candidates: num(telemetry.evidence_candidates),
      evidence_processing_ms: num(telemetry.evidence_processing_ms),
      workflow_steps_ms: steps,
      ai_requests: 0,
      tokens: null,
      remote_inference_energy_wh: null,
      local_energy_wh: null,
      measurement_coverage: 'deterministic-workflow-only'
    },
    functional_units: { energy_per_human_verified_decision_wh: null, basis: 'unavailable', coverage: null },
    source: 'evaluations/resources/browser-benchmark.json',
    limitations: [
      'Synthetic fixture, not a real repository sample.',
      'Wall-clock workflow timings only; no CPU time, energy or remote inference.',
      'No human decisions and no human-confirmed quality labels.',
      'One imported AI proposal fixture was not accepted; it is not a verified decision.'
    ]
  };
}

const METRICS = [
  { key:'evidence_precision', label:'Evidence precision', unit:'%', get: record => record.quality.precision, format: value => `${(value * 100).toFixed(1)}%`, state: record => record.quality.label_status === 'human-confirmed' ? 'measured' : record.quality.precision == null ? 'unavailable' : 'ai-assisted-unconfirmed' },
  { key:'evidence_recall', label:'Evidence recall', unit:'%', get: record => record.quality.recall, format: value => `${(value * 100).toFixed(1)}%`, state: record => record.quality.label_status === 'human-confirmed' ? 'measured' : record.quality.recall == null ? 'unavailable' : 'ai-assisted-unconfirmed' },
  { key:'verified_decisions', label:'Human-verified decisions', unit:'count', get: record => record.outcomes.human_reviewed, format: value => String(value), state: record => record.outcomes.human_reviewed == null ? 'unavailable' : 'measured' },
  { key:'invalid_citations', label:'Invalid citations', unit:'count', get: record => record.quality.invalid_citations, format: value => String(value), state: record => record.quality.invalid_citations == null ? 'unavailable' : 'measured' },
  { key:'unsupported_conclusions', label:'Unsupported conclusions', unit:'count', get: record => record.quality.unsupported_conclusions, format: value => String(value), state: record => record.quality.unsupported_conclusions == null ? 'unavailable' : 'measured' },
  { key:'human_review_time_ms', label:'Human review time', unit:'ms', get: record => record.outcomes.human_review_time_ms, format: value => `${(value / 1000).toFixed(1)} s`, state: record => record.outcomes.human_review_time_ms == null ? 'unavailable' : 'measured' },
  { key:'github_api_requests', label:'GitHub API requests', unit:'count', get: record => record.resources.github_requests, format: value => String(value), state: record => record.resources.github_requests == null ? 'unavailable' : 'measured' },
  { key:'ai_requests', label:'AI requests', unit:'count', get: record => record.resources.ai_requests, format: value => String(value), state: record => record.resources.ai_requests == null ? 'unavailable' : 'measured' },
  { key:'uncached_input_tokens', label:'Uncached input tokens', unit:'tokens', get: record => record.resources.tokens?.uncached_input, format: value => value.toLocaleString('en'), state: record => record.resources.tokens?.uncached_input == null ? 'unavailable' : 'provider-reported' },
  { key:'cache_creation_tokens', label:'Cache-creation tokens', unit:'tokens', get: record => record.resources.tokens?.cache_creation, format: value => value.toLocaleString('en'), state: record => record.resources.tokens?.cache_creation == null ? 'unavailable' : 'provider-reported' },
  { key:'cache_read_tokens', label:'Cache-read tokens', unit:'tokens', get: record => record.resources.tokens?.cache_read, format: value => value.toLocaleString('en'), state: record => record.resources.tokens?.cache_read == null ? 'unavailable' : 'provider-reported' },
  { key:'output_tokens', label:'Output tokens', unit:'tokens', get: record => record.resources.tokens?.output, format: value => value.toLocaleString('en'), state: record => record.resources.tokens?.output == null ? 'unavailable' : 'provider-reported' },
  { key:'local_energy_wh', label:'Local energy', unit:'Wh', get: record => record.resources.local_energy_wh, format: value => `${value.toFixed(3)} Wh`, state: record => record.resources.local_energy_wh == null ? 'unavailable' : 'estimated' },
  { key:'remote_inference_energy_wh', label:'Remote inference energy', unit:'Wh', get: record => record.resources.remote_inference_energy_wh, format: value => `${value.toFixed(3)} Wh`, state: record => record.resources.remote_inference_energy_wh == null ? 'unavailable' : 'estimated' },
  { key:'energy_per_verified_decision_wh', label:'Energy per verified decision', unit:'Wh', get: record => record.functional_units?.energy_per_human_verified_decision_wh, format: value => `${value.toFixed(3)} Wh`, state: record => record.functional_units?.energy_per_human_verified_decision_wh == null ? 'unavailable' : 'estimated' },
  { key:'measurement_coverage', label:'Measurement coverage', unit:'text', get: record => record.resources.measurement_coverage, format: value => String(value), state: record => record.resources.measurement_coverage === 'unavailable' ? 'unavailable' : 'partial' }
];

export function buildComparison({ records = [], baseline = null, generatedAt = new Date().toISOString() } = {}) {
  const byMode = new Map();
  for (const record of records) {
    validateModeRecord(record);
    if (byMode.has(record.mode)) throw new Error(`Duplicate mode record: ${record.mode}`);
    byMode.set(record.mode, record);
  }
  const modes = REVIEW_MODES.map(mode => {
    const record = byMode.get(mode.id) || blankModeRecord(mode.id);
    return {
      id: mode.id,
      label: mode.label,
      state: record.state || (byMode.has(mode.id) ? 'partial' : 'unavailable'),
      target: record.target,
      label_status: record.quality?.label_status || 'unavailable',
      human_confirmed: Boolean(record.quality?.human_confirmed),
      source: record.source || null
    };
  });
  const metrics = {};
  for (const metric of METRICS) {
    const values = {};
    const states = {};
    for (const mode of modes) {
      const record = byMode.get(mode.id) || blankModeRecord(mode.id);
      const raw = metric.get(record);
      const value = metric.unit === 'text' ? (typeof raw === 'string' && raw ? raw : null) : num(raw);
      values[mode.id] = value;
      states[mode.id] = value == null ? 'unavailable' : metric.state(record);
    }
    metrics[metric.key] = { label: metric.label, unit: metric.unit, values, states, format: metric.format };
  }
  const targets = new Set(modes.filter(mode => mode.target?.repository && mode.target?.commit_sha).map(mode => `${mode.target.repository}@${mode.target.commit_sha}`));
  const limitations = [
    'Modes with no record are shown as unavailable; unavailable is not zero.',
    'AI-assisted labels remain unconfirmed until a human confirms them; their precision/recall cells are not measured human evidence.',
    'No value is inferred from wall-clock time, GitHub requests, prompt bytes or WebMCP response bytes.',
    'Local computing energy and remote inference energy are separate; neither is added to the other.'
  ];
  if (targets.size > 1) limitations.push('Mode records target different repository revisions; columns are not directly comparable.');
  if (baseline) limitations.push(`The preserved 0.3.0 Django baseline is a separate reference target (${baseline.target?.commit_sha || 'unknown commit'}) and is not merged into these columns.`);
  return {
    schema_version: COMPARISON_SCHEMA_VERSION,
    generated_at: generatedAt,
    status: records.length ? 'partial' : 'not-run',
    targets: [...targets],
    target_consistent: targets.size <= 1,
    modes,
    metrics,
    reference: baseline ? {
      label: 'Preserved 0.3.0 quality baseline (different target)',
      repository: baseline.target?.repository || null,
      commit_sha: baseline.target?.commit_sha || null,
      quality: baseline.quality || null,
      resources: baseline.resources || null
    } : null,
    limitations
  };
}

export function comparisonMarkdown(comparison) {
  const modeLabels = comparison.modes.map(mode => mode.label.replaceAll('|', '\\|'));
  const lines = [
    '# Five-mode resource and quality comparison',
    '',
    `Generated: ${comparison.generated_at}`,
    '',
    `Status: **${comparison.status}**. \`unavailable\` means no compatible measurement exists; it is not zero.`,
    '',
    '| Metric | ' + modeLabels.join(' | ') + ' |',
    '| --- | ' + comparison.modes.map(() => '---').join(' | ') + ' |'
  ];
  for (const [key, metric] of Object.entries(comparison.metrics)) {
    const cells = comparison.modes.map(mode => {
      const value = metric.values[mode.id];
      return value == null ? 'unavailable' : metric.format(value);
    });
    lines.push(`| ${metric.label} | ${cells.join(' | ')} |`);
  }
  lines.push('', '## Mode states', '');
  for (const mode of comparison.modes) {
    const target = mode.target ? `${mode.target.repository}${mode.target.commit_sha ? ` @ ${mode.target.commit_sha.slice(0, 12)}` : ''}` : 'no target';
    lines.push(`- **${mode.label}**: ${mode.state}; quality labels: ${mode.label_status}; target: ${target}.`);
  }
  lines.push('', '## Limitations', '');
  for (const limitation of comparison.limitations) lines.push(`- ${limitation}`);
  if (comparison.reference) {
    lines.push('', '## Reference baseline', '', `${comparison.reference.label}: ${comparison.reference.repository || 'unknown'} @ ${comparison.reference.commit_sha || 'unknown'}. It is not merged into the mode columns.`);
  }
  return lines.join('\n') + '\n';
}
