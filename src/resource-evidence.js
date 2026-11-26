/**
 * Provider-neutral resource evidence primitives.
 *
 * Imports are treated as untrusted data. Every function here is deterministic and
 * offline: no model call, network request or Python dependency. Raw prompts,
 * responses, reviewer identity and local paths are deliberately not part of the
 * normalized shapes or the public export allowlist.
 */

import { byteLength, resourceEventId, sha256Hex, stableStringify } from './resource-ids.js';

export const RESOURCE_EVENT_SCHEMA_VERSION = '1.0.0';
export const PROMPT_FORMAT_VERSION = '1.0.0';
export const AI_USAGE_ADAPTER_VERSION = '1.0.0';

export const EVENT_TYPES = Object.freeze([
  'ai-usage', 'github-request', 'cache', 'inventory', 'retrieval', 'evidence-processing',
  'webmcp-invocation', 'prompt-generated', 'prompt-downloaded', 'export',
  'codecarbon-measurement', 'review-execution'
]);

export const TOKEN_BASES = Object.freeze(['provider-reported', 'client-reported', 'estimated', 'unavailable']);
export const MATCH_STATES = Object.freeze([
  'exact', 'documented_alias', 'explicit_proxy', 'ambiguous', 'unsupported', 'unknown'
]);

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const int = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null);
const num = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const str = (value, max = 240) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
const bool = value => (typeof value === 'boolean' ? value : null);
const isoOrNull = value => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
function blankTokens() {
  return {
    input_total: null, uncached_input: null, cache_creation: null, cache_read: null,
    output: null, reasoning: null, reasoning_included_in_output: null, basis: 'unavailable'
  };
}

function sourceBlock(adapter, method, confidence, reference = null) {
  return { adapter, method, confidence, reference };
}

function qualityBlock(completeness, missing = [], notes = []) {
  return { completeness, missing: [...new Set(missing)].sort(), notes: notes.slice(0, 12) };
}

/** Select only numeric usage fields; never copy prompt or response content. */
function providerUsage(raw) {
  if (!isObject(raw)) return null;
  const keys = [
    'input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens',
    'prompt_tokens', 'completion_tokens', 'cached_tokens', 'reasoning_tokens', 'total_tokens'
  ];
  const picked = {};
  for (const key of keys) {
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) picked[key] = raw[key];
  }
  for (const group of ['prompt_tokens_details', 'completion_tokens_details']) {
    if (isObject(raw[group])) {
      const nested = {};
      for (const [key, value] of Object.entries(raw[group])) {
        if (typeof value === 'number' && Number.isFinite(value)) nested[key] = value;
      }
      if (Object.keys(nested).length) picked[group] = nested;
    }
  }
  return Object.keys(picked).length ? picked : null;
}

function detectAdapter(record, usage) {
  const explicit = record.normalization?.adapter || record.usage_adapter;
  if (explicit) return String(explicit).toLowerCase();
  if (isObject(record.tokens) && ('input_total' in record.tokens || 'uncached_input' in record.tokens)) return 'generic';
  if (isObject(record.measurements?.tokens) && ('input_total' in record.measurements.tokens || 'uncached_input' in record.measurements.tokens)) return 'generic';
  const provider = String(record.provider || record.client_provider || '').toLowerCase();
  if (provider.includes('anthropic') || 'input_tokens' in usage || 'output_tokens' in usage || 'cache_creation_input_tokens' in usage) return 'anthropic';
  if (provider.includes('openai') || 'prompt_tokens' in usage || 'completion_tokens' in usage) return 'openai';
  if (isObject(record.tokens) || isObject(record.measurements?.tokens)) return 'generic';
  return 'generic';
}

function normalizeTokens(adapter, usage) {
  const tokens = blankTokens();
  const notes = [];
  const missing = [];
  if (adapter === 'anthropic') {
    const input = int(usage.input_tokens);
    const cacheCreation = int(usage.cache_creation_input_tokens);
    const cacheRead = int(usage.cache_read_input_tokens);
    const output = int(usage.output_tokens);
    tokens.uncached_input = input;
    tokens.cache_creation = cacheCreation;
    tokens.cache_read = cacheRead;
    tokens.output = output;
    tokens.reasoning = int(usage.reasoning_tokens);
    if (input != null) tokens.input_total = input + (cacheCreation ?? 0) + (cacheRead ?? 0);
    // Anthropic reports cache categories separately from input_tokens. Absent
    // cache fields mean no cache use, not an unknown quantity.
    tokens.basis = 'provider-reported';
    if (tokens.input_total == null) missing.push('tokens.input_total');
    if (tokens.output == null) missing.push('tokens.output');
    notes.push('Anthropic normalization: input_total = input_tokens + cache_creation_input_tokens + cache_read_input_tokens.');
  } else if (adapter === 'openai') {
    const prompt = int(usage.prompt_tokens);
    const cached = int(usage.prompt_tokens_details?.cached_tokens ?? usage.cached_tokens);
    const output = int(usage.completion_tokens);
    const reasoning = int(usage.completion_tokens_details?.reasoning_tokens ?? usage.reasoning_tokens);
    tokens.input_total = prompt;
    tokens.cache_read = cached;
    tokens.uncached_input = prompt != null ? prompt - (cached ?? 0) : null;
    tokens.output = output;
    tokens.reasoning = reasoning;
    tokens.reasoning_included_in_output = reasoning != null ? true : null;
    tokens.basis = 'provider-reported';
    if (tokens.input_total == null) missing.push('tokens.input_total');
    if (tokens.output == null) missing.push('tokens.output');
    if (cached == null && prompt != null) notes.push('OpenAI reported no cached-token detail; cache_read is left null rather than assumed zero.');
    notes.push('OpenAI normalization: prompt_tokens includes cached tokens; completion_tokens includes reasoning tokens. Reasoning is not added again.');
  } else {
    const canonical = isObject(usage) && ('input_total' in usage || 'uncached_input' in usage || 'output' in usage)
      ? usage : {};
    tokens.input_total = int(canonical.input_total);
    tokens.uncached_input = int(canonical.uncached_input);
    tokens.cache_creation = int(canonical.cache_creation);
    tokens.cache_read = int(canonical.cache_read);
    tokens.output = int(canonical.output);
    tokens.reasoning = int(canonical.reasoning);
    tokens.reasoning_included_in_output = bool(canonical.reasoning_included_in_output);
    tokens.basis = TOKEN_BASES.includes(canonical.basis) ? canonical.basis : 'provider-reported';
    if (tokens.input_total == null && tokens.uncached_input == null) missing.push('tokens.input_total');
    if (tokens.output == null) missing.push('tokens.output');
    notes.push('Generic normalization: token categories are preserved as supplied; missing categories remain null.');
  }
  if (tokens.reasoning != null && tokens.reasoning_included_in_output == null) {
    notes.push('Reasoning tokens are reported but their inclusion in output is unknown; they are not added to output.');
  }
  return { tokens, missing, notes };
}

/**
 * Normalize one provider/client usage record or an already-canonical record.
 * Returns a metadata-only `ai-usage` resource event.
 */
export function normalizeAIUsage(record, {
  now = new Date(), reviewExecutionId = null, reviewId = null
} = {}) {
  if (!isObject(record)) throw new Error('AI usage record must be an object.');
  const executionId = str(record.review_execution_id || record.reviewExecutionId || reviewExecutionId, 120);
  if (!executionId) throw new Error('AI usage record is missing review_execution_id; bind it to a review before import.');
  const occurredSource = record.occurred_at || record.timestamp || record.created_at || null;
  const occurredAt = isoOrNull(occurredSource) || new Date(now).toISOString();
  const provider = str(record.provider || record.client_provider, 80);  const client = str(record.client || record.client_name, 80);
  const clientVersion = str(record.client_version, 80);
  const requestedModel = typeof record.model === 'string'
    ? str(record.model, 160)
    : str(record.model?.requested || record.model?.name, 160);
  const resolvedModel = typeof record.model === 'object'
    ? str(record.model?.resolved || record.model?.id, 160) : null;
  const modelVersion = typeof record.model === 'object' ? str(record.model?.version, 120) : null;

  const usage = isObject(record.usage) ? record.usage
    : isObject(record.provider_usage) ? record.provider_usage
      : isObject(record.measurements?.tokens) ? record.measurements.tokens
        : isObject(record.tokens) ? record.tokens : {};
  const adapter = detectAdapter(record, usage);
  const { tokens, missing, notes } = normalizeTokens(adapter, isObject(record.measurements?.tokens) && adapter === 'generic' ? record.measurements.tokens : usage);

  if (!occurredSource) missing.push('occurred_at');
  if (!provider) missing.push('provider');
  if (!requestedModel && !resolvedModel) missing.push('model');
  if (!client) missing.push('client');

  const reasoning = tokens.reasoning;
  const cost = isObject(record.cost) ? record.cost : {};
  const reportedCost = num(record.reported_cost_usd ?? cost.reported_usd);
  const estimatedCost = num(record.estimated_cost_usd ?? cost.estimated_usd ?? (typeof record.cost_usd === 'number' ? record.cost_usd : null));
  const costBasis = reportedCost != null ? 'provider-reported'
    : estimatedCost != null ? (str(record.cost_source, 60) || 'client-reported-estimate') : 'unavailable';

  const requestId = str(record.request_id || record.message_id, 160);
  const sessionId = str(record.session_id, 160);
  const usageScope = record.usage_scope === 'session' || record.accounting?.scope === 'session' ? 'session' : 'request';
  const retries = int(record.retries ?? record.retry_count);
  const toolCalls = int(record.tool_calls ?? record.tool_call_count);
  const providerUsageRaw = providerUsage(usage);

  const completeness = missing.length === 0 ? 'complete'
    : (tokens.input_total != null || tokens.uncached_input != null || tokens.output != null) ? 'partial' : 'unavailable';

  const event = {
    schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
    event_type: 'ai-usage',
    event_id: null,
    recorded_at: new Date(now).toISOString(),
    occurred_at: occurredAt,
    review_execution_id: executionId,
    review_id: str(record.review_id || reviewId, 120),
    provider,
    client,
    client_version: clientVersion,
    model: {
      requested: requestedModel,
      resolved: resolvedModel,
      version: modelVersion,
      match: MATCH_STATES.includes(record.model?.match) ? record.model.match : null
    },
    session_id: sessionId,
    request_id: requestId,
    usage_scope: usageScope,
    workload: str(record.workload || record.cleer_workload, 60),
    retries,
    tool_calls: toolCalls,
    service_tier: str(record.service_tier, 80),
    reasoning_config: str(record.reasoning_config, 120),
    usage_source: str(record.usage_source, 80) || (provider ? 'provider-reported' : 'unknown'),
    tokens,
    performance: {
      duration_ms: num(record.duration_ms),
      time_to_first_token_ms: num(record.time_to_first_token_ms),
      output_tokens_per_second: num(record.output_tokens_per_second)
    },
    cost: {
      reported_usd: reportedCost,
      estimated_usd: estimatedCost,
      basis: costBasis,
      note: str(cost.note || record.cost_note, 240)
    },
    energy: {
      method: null, dataset_version: null, boundary: null, mean_wh: null,
      standard_deviation_wh: null, lower_wh: null, upper_wh: null, basis: 'unavailable'
    },
    source: sourceBlock('ai-usage-import', 'provider-or-client-record', 'provider-reported', null),
    accounting: { scope: usageScope, counted: true },
    provider_usage: providerUsageRaw,
    normalization: { adapter, version: AI_USAGE_ADAPTER_VERSION, notes },
    quality: qualityBlock(completeness, missing, notes)
  };
  if (!occurredSource) event.quality.notes.push('No source timestamp was supplied; occurred_at is the import time.');
  if (usageScope === 'session') event.quality.notes.push('Session-scope record. It must not be added to request-level records for the same session.');
  if (!sessionId) event.quality.notes.push('No session_id was supplied; request/session double-count reconciliation cannot group this record.');
  if (reasoning != null && tokens.reasoning_included_in_output === false) {
    event.quality.notes.push('Reasoning tokens are not included in output and must remain a separate category.');
  }
  event.event_id = resourceEventId({
    event_type: 'ai-usage', review_execution_id: executionId, provider, client,
    request_id: requestId, session_id: sessionId, occurred_at: occurredSource ? occurredAt : null,
    model: [requestedModel, resolvedModel, modelVersion], tokens
  });
  return event;
}

/** Validate a normalized AI usage event; returns {ok, errors}. */
export function validateAIUsageEvent(event) {
  const errors = [];
  if (!isObject(event)) return { ok: false, errors: ['event must be an object'] };
  if (event.schema_version !== RESOURCE_EVENT_SCHEMA_VERSION) errors.push('unsupported schema_version');
  if (event.event_type !== 'ai-usage') errors.push('event_type must be ai-usage');
  if (typeof event.event_id !== 'string' || !/^[0-9a-f]{64}$/.test(event.event_id)) errors.push('event_id must be 64 lowercase hex characters');
  if (!event.review_execution_id || typeof event.review_execution_id !== 'string') errors.push('review_execution_id is required');
  if (!isoOrNull(event.occurred_at)) errors.push('occurred_at must be an ISO timestamp');
  if (!event.tokens || typeof event.tokens !== 'object') errors.push('tokens object is required');
  else {
    for (const key of ['input_total', 'uncached_input', 'cache_creation', 'cache_read', 'output', 'reasoning']) {
      const value = event.tokens[key];
      if (value !== null && value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) errors.push(`tokens.${key} must be a non-negative number or null`);
    }
    if (!TOKEN_BASES.includes(event.tokens.basis)) errors.push('tokens.basis is invalid');
  }
  if (!event.quality || !['complete', 'partial', 'estimated', 'unavailable'].includes(event.quality.completeness)) errors.push('quality.completeness is invalid');
  if (!event.source || typeof event.source.adapter !== 'string') errors.push('source.adapter is required');
  return { ok: errors.length === 0, errors };
}

/** Validate an event from any supported resource event type. */
export function validateResourceEvent(event) {
  if (!isObject(event)) return { ok: false, errors: ['event must be an object'] };
  if (event.event_type === 'ai-usage') return validateAIUsageEvent(event);
  const errors = [];
  if (event.schema_version !== RESOURCE_EVENT_SCHEMA_VERSION) errors.push('unsupported schema_version');
  if (!EVENT_TYPES.includes(event.event_type)) errors.push('unknown event_type');
  if (typeof event.event_id !== 'string' || !/^[A-Za-z0-9:_-]{8,80}$/.test(event.event_id)) errors.push('event_id is invalid');
  if (typeof event.review_execution_id !== 'string' || !event.review_execution_id) errors.push('review_execution_id is required');
  if (event.occurred_at && !isoOrNull(event.occurred_at)) errors.push('occurred_at must be an ISO timestamp');
  if (!isObject(event.measurements)) errors.push('measurements object is required');
  return { ok: errors.length === 0, errors };
}

/** Validate the optional resource section of a saved review. */
export function validateResourceSnapshot(snapshot) {
  if (snapshot === undefined || snapshot === null) return null;
  if (!isObject(snapshot)) throw new Error('Saved review has an invalid resource section.');
  if (snapshot.schema_version !== RESOURCE_EVENT_SCHEMA_VERSION) throw new Error('Saved review has an unsupported resource schema version.');
  if (typeof snapshot.review_execution_id !== 'string' || !snapshot.review_execution_id) throw new Error('Saved review resource section is missing review_execution_id.');
  if (snapshot.review_id !== null && snapshot.review_id !== undefined && typeof snapshot.review_id !== 'string') throw new Error('Saved review resource section has an invalid review_id.');
  if (!Array.isArray(snapshot.events) || snapshot.events.length > 1000) throw new Error('Saved review resource section has an invalid event list.');
  if (!isObject(snapshot.summary)) throw new Error('Saved review resource section is missing a summary.');
  if (!isObject(snapshot.quality)) throw new Error('Saved review resource section is missing quality metadata.');
  for (const event of snapshot.events) {
    const result = validateResourceEvent(event);
    if (!result.ok) throw new Error(`Saved review resource event is invalid: ${result.errors[0]}`);
    if (event.review_execution_id !== snapshot.review_execution_id) throw new Error('Saved review resource event belongs to a different execution.');
  }
  return snapshot;
}

/** Deduplicate immutable imported events. Identical IDs are skipped; conflicts are rejected. */
export function dedupeResourceEvents(events) {
  if (!Array.isArray(events)) throw new Error('Expected an array of resource events.');
  const seen = new Map();
  const kept = [];
  const duplicates = [];
  const comparable = event => {
    const copy = { ...event };
    delete copy.recorded_at; // collection time differs between imports and is not content
    return stableStringify(copy);
  };
  for (const event of events) {
    if (!isObject(event) || typeof event.event_id !== 'string') throw new Error('Resource event is missing event_id.');
    const previous = seen.get(event.event_id);
    if (previous) {
      if (comparable(previous) !== comparable(event)) throw new Error(`Resource event ${event.event_id} has conflicting content.`);
      duplicates.push(event.event_id);
      continue;
    }
    seen.set(event.event_id, event);
    kept.push(event);
  }
  return { events: kept, duplicates };
}

/**
 * Prevent request-level and session-level AI usage from being added together.
 * Request records win when they exist; ambiguous session summaries are not counted.
 */
export function reconcileAIUsage(events) {
  const list = (Array.isArray(events) ? events : []).filter(event => event?.event_type === 'ai-usage').map(event => JSON.parse(JSON.stringify(event)));
  const groups = new Map();
  for (const event of list) {
    const key = event.session_id || `anon:${event.event_id}`;
    const group = groups.get(key) || { requests: [], sessions: [] };
    if (event.usage_scope === 'session') group.sessions.push(event); else group.requests.push(event);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.requests.length && group.sessions.length) {
      for (const session of group.sessions) {
        session.accounting = { ...(session.accounting || {}), scope: 'session', counted: false };
        session.quality = { ...(session.quality || {}), completeness: session.quality?.completeness || 'partial', missing: session.quality?.missing || [], notes: [...(session.quality?.notes || []), 'Session summary not counted: request-level usage for the same session is available.'] };
      }
    }
    if (!group.requests.length && group.sessions.length > 1) {
      for (const session of group.sessions) {
        session.accounting = { ...(session.accounting || {}), scope: 'session', counted: false };
        session.quality = { ...(session.quality || {}), notes: [...(session.quality?.notes || []), 'Ambiguous duplicate session summaries; none counted.'] };
      }
    }
  }
  return list;
}

function sumField(events, getter) {
  const values = events.map(getter);
  if (!values.length || values.some(value => typeof value !== 'number' || !Number.isFinite(value))) return null;
  return values.reduce((a, b) => a + b, 0);
}

/** Aggregate token categories without treating missing values as zero. */
export function aggregateAIUsage(events) {
  const reconciled = reconcileAIUsage(events);
  const counted = reconciled.filter(event => event.accounting?.counted !== false);
  const requests = counted.filter(event => event.usage_scope === 'request');
  const sessions = counted.filter(event => event.usage_scope === 'session');
  const tokens = {
    input_total: sumField(counted, event => event.tokens?.input_total),
    uncached_input: sumField(counted, event => event.tokens?.uncached_input),
    cache_creation: sumField(counted, event => event.tokens?.cache_creation),
    cache_read: sumField(counted, event => event.tokens?.cache_read),
    output: sumField(counted, event => event.tokens?.output),
    reasoning: sumField(counted, event => event.tokens?.reasoning)
  };
  const tokenized = counted.filter(event => {
    const t = event.tokens || {};
    return ['input_total', 'uncached_input', 'cache_creation', 'cache_read', 'output', 'reasoning'].some(key => typeof t[key] === 'number');
  });
  const costs = {
    reported_usd: sumField(counted, event => event.cost?.reported_usd),
    estimated_usd: sumField(counted, event => event.cost?.estimated_usd)
  };
  const models = [...new Set(counted.map(event => event.model?.resolved || event.model?.requested).filter(Boolean))].sort();
  const perField = {};
  for (const key of Object.keys(tokens)) {
    perField[key] = `${counted.filter(event => typeof event.tokens?.[key] === 'number').length}/${counted.length}`;
  }
  return {
    schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
    events: counted.length,
    excluded_events: reconciled.length - counted.length,
    requests: requests.length,
    sessions: sessions.length,
    tokens,
    token_coverage: perField,
    tokens_complete: Object.values(tokens).every(value => value !== null),
    costs,
    models,
    reasoning_handling: 'Reasoning is reported separately. It is never added to output because provider inclusion semantics differ.',
    quality: {
      completeness: counted.length && Object.values(tokens).every(value => value !== null) ? 'complete' : counted.length ? 'partial' : 'unavailable',
      missing: Object.entries(tokens).filter(([, value]) => value === null).map(([key]) => `tokens.${key}`),
      notes: [
        'Only counted request-level or session-level records are aggregated, never both for one session.',
        'A null token field means at least one counted record did not report it; it is not zero.',
        tokenized.length === counted.length ? 'All counted records contain at least one token category.' : 'Some counted records contain no token category.'
      ]
    },
    records: reconciled
  };
}

/** Build a metadata-only prompt event. The prompt text itself is never stored. */
export function createPromptEvent({
  review, prompt = '', data = null, action = 'generated', now = new Date(), intendedMethod = 'prompt-based-ai'
} = {}) {
  if (!review || typeof review !== 'object') throw new Error('A review is required for prompt metadata.');
  if (!review.reviewExecutionId) throw new Error('Review is missing reviewExecutionId.');
  if (typeof prompt !== 'string') throw new Error('Prompt metadata requires the serialized prompt.');
  const hash = sha256Hex(prompt);
  const promptId = `prm-${sha256Hex(stableStringify({ execution: review.reviewExecutionId, hash, format: PROMPT_FORMAT_VERSION })).slice(0, 24)}`;
  const questionIds = (review.questions || []).map(question => question.id).filter(Boolean).slice(0, 1000);
  const evidenceCount = (review.questions || []).reduce((sum, question) => sum + (question.evidence?.length || 0), 0);
  const truncated = Boolean(data?.truncated || data?.promptWarnings?.length);
  const eventType = action === 'downloaded' ? 'prompt-downloaded' : 'prompt-generated';
  const measurements = {
    prompt: {
      prompt_id: promptId,
      format_version: PROMPT_FORMAT_VERSION,
      bytes: byteLength(prompt),
      hash,
      questions: questionIds.length,
      question_ids: questionIds,
      evidence: evidenceCount,
      truncated,
      action,
      intended_method: intendedMethod
    }
  };
  return {
    schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
    event_type: eventType,
    event_id: resourceEventId({
      event_type: eventType, review_execution_id: review.reviewExecutionId, prompt_id: promptId, hash, action
    }),
    recorded_at: new Date(now).toISOString(),
    occurred_at: new Date(now).toISOString(),
    review_execution_id: review.reviewExecutionId,
    review_id: review.reviewId || null,
    measurements,
    source: sourceBlock('faster-prompt', action, 'measured', null),
    quality: qualityBlock('complete', [], [
      'The prompt content hash and size are recorded; the prompt text is not.',
      'Generating or downloading a prompt is not evidence that inference occurred.'
    ]),
    accounting: { scope: 'operation', counted: true }
  };
}

/* ------------------------------------------------------------------ */
/* CodeCarbon CSV import                                              */
/* ------------------------------------------------------------------ */

/** Minimal RFC 4180-style CSV parser for CodeCarbon output. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = String(text || '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (char === '\r') { /* handled by the following \n */ }
    else field += char;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows.shift().map(header => header.trim());
  return {
    headers,
    rows: rows.filter(row => row.some(value => value.trim() !== '')).map(row => {
      const record = {};
      headers.forEach((header, index) => { record[header] = row[index] ?? ''; });
      return record;
    })
  };
}

const codeCarbonNumber = value => {
  if (value === '' || value === undefined || value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

function trackingBoundary(mode) {
  const value = String(mode || '').toLowerCase();
  if (value === 'process') return 'process-and-descendants';
  if (value === 'machine') return 'whole-host';
  return 'unknown';
}

/**
 * Normalize CodeCarbon 3.x CSV rows. Energy is converted from kWh to Wh and
 * emissions from kgCO2e to gCO2e; the source values are retained alongside.
 */
export function normalizeCodeCarbonRows(text, {
  reviewExecutionId, reviewId = null, now = new Date(), maxRows = 50
} = {}) {
  if (!reviewExecutionId) throw new Error('CodeCarbon import requires review_execution_id.');
  const { headers, rows } = parseCsv(text);
  const required = ['timestamp', 'run_id', 'duration', 'emissions', 'energy_consumed'];
  const missingHeaders = required.filter(header => !headers.includes(header));
  if (missingHeaders.length) throw new Error(`CodeCarbon CSV is missing required columns: ${missingHeaders.join(', ')}`);
  const events = [];
  const warnings = [];
  if (rows.length > maxRows) warnings.push(`Only the first ${maxRows} of ${rows.length} CodeCarbon rows were imported.`);
  for (const row of rows.slice(0, maxRows)) {
    const durationSeconds = codeCarbonNumber(row.duration);
    const energyKwh = codeCarbonNumber(row.energy_consumed);
    const emissionsKg = codeCarbonNumber(row.emissions);
    if (energyKwh == null || emissionsKg == null) {
      warnings.push(`Skipped CodeCarbon row ${row.run_id || '(no run id)'}: missing energy or emissions value.`);
      continue;
    }
    if (durationSeconds != null && durationSeconds < 1) {
      warnings.push(`CodeCarbon run ${row.run_id || '(no run id)'} lasted under one second; sampling may not be representative.`);
    }
    const cpuKwh = codeCarbonNumber(row.cpu_energy);
    const gpuKwh = codeCarbonNumber(row.gpu_energy);
    const ramKwh = codeCarbonNumber(row.ram_energy);
    const gpuCount = codeCarbonNumber(row.gpu_count);
    const gpuModel = str(row.gpu_model, 160);
    const gpuAvailable = !(gpuCount === 0 || !gpuModel || (gpuKwh === 0 && !gpuModel));
    const trackingMode = str(row.tracking_mode, 40);
    const boundary = trackingBoundary(trackingMode);
    const missing = [];
    if (!gpuAvailable) {
      missing.push('energy.gpu');
      warnings.push(`GPU energy is unavailable for run ${row.run_id || '(no run id)'}; it is not reported as a measured zero.`);
    }
    const occurredAt = isoOrNull(row.timestamp) || new Date(now).toISOString();
    const totalWh = energyKwh * 1000;
    const totalG = emissionsKg * 1000;
    const event = {
      schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
      event_type: 'codecarbon-measurement',
      event_id: resourceEventId({
        event_type: 'codecarbon-measurement', review_execution_id: reviewExecutionId,
        run_id: row.run_id || null, occurred_at: occurredAt, total_wh: totalWh, total_gco2e: totalG
      }),
      recorded_at: new Date(now).toISOString(),
      occurred_at: occurredAt,
      review_execution_id: reviewExecutionId,
      review_id: reviewId,
      duration_ms: durationSeconds == null ? null : durationSeconds * 1000,
      measurements: {
        energy: {
          total_wh: totalWh,
          cpu_wh: cpuKwh == null ? null : cpuKwh * 1000,
          gpu_wh: gpuAvailable && gpuKwh != null ? gpuKwh * 1000 : null,
          ram_wh: ramKwh == null ? null : ramKwh * 1000,
          cpu_power_w: codeCarbonNumber(row.cpu_power),
          gpu_power_w: gpuAvailable ? codeCarbonNumber(row.gpu_power) : null,
          ram_power_w: codeCarbonNumber(row.ram_power),
          method: 'codecarbon',
          boundary,
          measurement: 'estimated',
          gpu_measured: gpuAvailable && gpuKwh != null,
          source_units: { energy_consumed: 'kWh', component_energy: 'kWh', power: 'W' }
        },
        carbon: {
          total_gco2e: totalG,
          operational_gco2e: totalG,
          basis: 'codecarbon-estimate',
          source_units: { emissions: 'kgCO2e' }
        },
        cpu: {
          percent: codeCarbonNumber(row.cpu_utilization_percent),
          measurement: codeCarbonNumber(row.cpu_utilization_percent) == null ? 'unavailable' : 'sampled'
        },
        environment: {
          os: str(row.os, 80),
          cpu_model: str(row.cpu_model, 160),
          cpu_count: codeCarbonNumber(row.cpu_count),
          gpu_model: gpuModel,
          gpu_count: gpuCount,
          ram_total_gb: codeCarbonNumber(row.ram_total_size),
          country_iso_code: str(row.country_iso_code, 8),
          region: str(row.region, 120),
          tracking_mode: trackingMode,
          codecarbon_version: str(row.codecarbon_version, 40),
          pue: codeCarbonNumber(row.pue),
          on_cloud: str(row.on_cloud, 8),
          sampling_interval_s: null
        }
      },
      source: sourceBlock('codecarbon-csv', 'import', 'estimated', 'CodeCarbon'),
      quality: qualityBlock(missing.length ? 'partial' : 'complete', missing, [
        'CodeCarbon energy values are estimates produced by its hardware models, not direct whole-system measurements.',
        'Emissions use CodeCarbon carbon-intensity assumptions; they are not a location-independent fact.',
        'Project name, coordinates and local paths are not imported.'
      ]),
      accounting: { scope: 'operation', counted: true }
    };
    events.push(event);
  }
  return { events, warnings, headers };
}

/** Refuse to add measurements whose physical boundaries overlap. */
export function assertNonOverlappingMeasurements(events) {
  const list = (events || []).filter(event => event?.event_type === 'codecarbon-measurement');
  if (!list.length) return { ok: true, reason: null };
  const boundaries = [...new Set(list.map(event => event.measurements?.energy?.boundary || 'unknown'))];
  if (boundaries.length > 1) {
    return { ok: false, reason: `Measurements use different boundaries (${boundaries.join(', ')}); do not add them.` };
  }
  const intervals = list.map(event => {
    const start = new Date(event.occurred_at).getTime();
    const duration = typeof event.duration_ms === 'number' ? event.duration_ms : null;
    return { start, end: duration == null ? null : start + duration };
  }).sort((a, b) => a.start - b.start);
  if (list.length > 1 && intervals.some(interval => interval.end == null)) {
    return { ok: false, reason: 'Measurement duration is unavailable for at least one run; non-overlap cannot be established.' };
  }
  for (let i = 1; i < intervals.length; i++) {
    const previous = intervals[i - 1];
    const current = intervals[i];
    if (previous.end != null && current.start < previous.end) {
      return { ok: false, reason: 'Measurement intervals overlap; do not add them.' };
    }
  }
  return { ok: true, reason: null, boundary: boundaries[0] };
}

export function aggregateCodeCarbon(events) {
  const list = (events || []).filter(event => event?.event_type === 'codecarbon-measurement');
  const overlap = assertNonOverlappingMeasurements(list);
  if (!overlap.ok) return { ok: false, reason: overlap.reason, measurements: list.length, energy_wh: null, carbon_gco2e: null };
  const energy = sumField(list, event => event.measurements?.energy?.total_wh);
  const carbon = sumField(list, event => event.measurements?.carbon?.total_gco2e);
  const duration = sumField(list, event => event.duration_ms);
  const missing = [...new Set(list.flatMap(event => event.quality?.missing || []))];
  return {
    ok: true,
    measurements: list.length,
    boundary: overlap.boundary || null,
    energy_wh: energy,
    carbon_gco2e: carbon,
    duration_ms: duration,
    gpu_measured: list.some(event => event.measurements?.energy?.gpu_measured === true),
    methods: [...new Set(list.map(event => event.measurements?.energy?.method).filter(Boolean))],
    quality: {
      completeness: energy == null || carbon == null ? 'partial' : missing.length ? 'partial' : 'complete',
      missing
    }
  };
}

/* ------------------------------------------------------------------ */
/* Public export allowlist                                            */
/* ------------------------------------------------------------------ */

/** Explicit allowlist. Never spread raw event objects into a public export. */
export function publicResourceEvent(event) {
  if (!isObject(event)) return null;
  const measurements = {};
  const m = isObject(event.measurements) ? event.measurements : {};
  for (const key of ['github', 'cache', 'processing', 'tools', 'prompt', 'tokens', 'performance', 'cost', 'energy', 'carbon', 'environment']) {
    if (isObject(m[key])) measurements[key] = JSON.parse(JSON.stringify(m[key]));
  }
  return {
    event_id: event.event_id,
    event_type: event.event_type,
    occurred_at: event.occurred_at,
    recorded_at: event.recorded_at,
    review_execution_id: event.review_execution_id,
    review_id: event.review_id ?? null,
    provider: event.provider ?? null,
    client: event.client ?? null,
    model: event.model ?? null,
    usage_scope: event.usage_scope ?? null,
    workload: event.workload ?? null,
    tokens: event.tokens ?? null,
    performance: event.performance ?? null,
    cost: event.cost ?? null,
    energy: event.energy ?? null,
    provider_usage: event.provider_usage ?? null,
    normalization: event.normalization ? { adapter: event.normalization.adapter, version: event.normalization.version } : null,
    measurements,
    source: event.source ? { adapter: event.source.adapter, method: event.source.method, confidence: event.source.confidence } : null,
    accounting: event.accounting ? { scope: event.accounting.scope, counted: event.accounting.counted !== false } : null,
    quality: event.quality ? {
      completeness: event.quality.completeness,
      missing: (event.quality.missing || []).slice(0, 40),
      notes: (event.quality.notes || []).slice(0, 12)
    } : null
  };
}

/** Sanitized, versioned export that a portfolio tool can consume. */
export function toResourceEvidenceExport(resource, review = null) {
  if (!isObject(resource)) throw new Error('Resource evidence is unavailable.');
  const events = Array.isArray(resource.events) ? resource.events.map(publicResourceEvent).filter(Boolean) : [];
  const times = events.map(event => event.occurred_at).filter(Boolean).sort();
  const questions = Array.isArray(review?.questions) ? review.questions : [];
  const humanReviewed = questions.filter(question => question.reviewState === 'human-reviewed').length;
  const unresolved = questions.filter(question => question.answer === 'needs-investigation').length;
  const mean = resource.estimate?.energy_wh?.mean;
  const coverage = resource.estimate?.coverage?.coverage;
  const functionalUnits = mean != null && humanReviewed > 0 ? {
    human_verified_decisions: humanReviewed,
    energy_per_human_verified_decision_wh: Math.round((mean / humanReviewed) * 1e6) / 1e6,
    basis: 'estimated',
    coverage: coverage ?? null,
    note: coverage != null && coverage < 1 ? 'Partial estimate; not a review total.' : 'Estimate from an imported factor dataset.'
  } : null;
  return {
    schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
    generated_at: resource.generated_at || new Date().toISOString(),
    review_id: resource.review_id || null,
    review_execution_id: resource.review_execution_id || null,
    repository: review?.repository?.url || null,
    commit_sha: review?.commitSha || null,
    faster: {
      version: resource.app?.version || null,
      revision: resource.app?.revision || null,
      source: resource.app?.source || 'https://github.com/mgifford/FASTER'
    },
    workload_category: 'repository-review',
    review_method: resource.method || review?.method || null,
    reporting_period: times.length ? { start: times[0], end: times[times.length - 1] } : null,
    verified_outcomes: review ? { total: questions.length, human_reviewed: humanReviewed, unresolved } : null,
    functional_units: functionalUnits,
    methodology: {
      resource_schema_version: RESOURCE_EVENT_SCHEMA_VERSION,
      estimation_method: resource.estimate?.method || null,
      dataset: resource.estimate?.dataset || null
    },
    coverage: {
      energy: resource.estimate?.coverage || null,
      local_measurements: resource.summary?.local?.measurements ?? 0,
      events: events.length
    },
    limitations: [
      ...(resource.quality?.notes || []),
      ...(resource.estimate?.reason ? [resource.estimate.reason] : []),
      ...(mean == null ? ['No remote inference energy estimate is available.'] : []),
      ...(resource.summary?.local?.energy_wh == null ? ['No local CodeCarbon measurement is bound to this execution.'] : [])
    ],
    summary: resource.summary || null,
    estimate: resource.estimate || null,
    quality: resource.quality || null,
    monitoring: resource.monitoring || null,
    events
  };
}
