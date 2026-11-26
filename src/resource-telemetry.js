/**
 * Metadata-only resource telemetry for one FASTER review execution.
 *
 * This module never stores repository text, prompts, model responses, reviewer
 * identity or local filesystem paths. Counters are deterministic; durations are
 * wall-clock observations from performance.now(), not CPU time. The collector is
 * bounded and performs no network requests.
 */

import { byteLength, createExecutionId, resourceEventId, stableStringify } from './resource-ids.js';

export const TELEMETRY_SCHEMA_VERSION = '1.0.0';
export const DEFAULT_MAX_EVENTS = 400;
const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
const iso = () => new Date().toISOString();

const emptyTokenSums = () => ({
  input_total: null, uncached_input: null, cache_creation: null, cache_read: null,
  output: null, reasoning: null
});
const emptyTokenCounts = () => ({
  input_total: 0, uncached_input: 0, cache_creation: 0, cache_read: 0, output: 0, reasoning: 0
});

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function blankSummary() {
  return {
    github: {
      requests: 0, by_type: {}, statuses: {}, response_bytes: null, decoded_bytes: null,
      cache_hits: 0, cache_misses: 0, retries: 0, rate_limit_hits: 0, duration_ms: null, failures: 0
    },
    evidence: {
      runs: 0, documents: 0, document_bytes: 0, rules: 0, questions: 0, candidates: 0,
      duplicates_removed: 0, negated_hints: 0, normative_hints: 0, contradiction_hints: 0,
      source_categories: {}, duration_ms: null
    },
    webmcp: {
      invocations: 0, by_tool: {}, failures: 0, repeated_reads: 0, input_bytes: null,
      output_bytes: null, evidence_items: 0, duration_ms: null
    },
    prompts: { generated: 0, downloaded: 0, bytes: 0, truncated: 0, hashes: [] },
    ai: {
      events: 0, requests: 0, sessions: 0, token_sums: emptyTokenSums(),
      token_counts: emptyTokenCounts(), token_missing: false, model_requests: 0
    },
    local: {
      measurements: 0, energy_wh: null, carbon_gco2e: null, duration_ms: null,
      tracking_modes: {}, boundaries: {}, gpu_measured: false
    },
    retrieval: {
      documents_discovered: 0, documents_retrieved: 0, code_retrieved: 0, documents_skipped: 0,
      issues_retrieved: 0, pull_requests_retrieved: 0
    },
    exports: { json: 0, markdown: 0, resource: 0, bytes: 0 }
  };
}

/**
 * Create a telemetry collector.
 * @param {object} options
 * @param {string} [options.reviewId] deterministic review identity, attached later if unknown
 * @param {string} [options.reviewExecutionId] one execution; several AI requests may share it
 * @param {string} [options.method] review method, e.g. deterministic-faster
 * @param {object|null} [options.app] application version/revision metadata
 * @param {number} [options.maxEvents] bounded event buffer
 * @param {Array} [options.events] existing sanitized events (for a saved review)
 * @param {string} [options.schemaVersion] event schema version
 */
export function createTelemetry({
  reviewId = null, reviewExecutionId = createExecutionId(), method = 'deterministic-faster',
  app = null, maxEvents = DEFAULT_MAX_EVENTS, events = [], schemaVersion = TELEMETRY_SCHEMA_VERSION
} = {}) {
  let currentReviewId = reviewId;
  const executionId = String(reviewExecutionId);
  const eventList = [];
  const seen = new Set();
  const webmcpKeys = new Set();
  const summary = blankSummary();
  let dropped = 0;
  let overheadMs = 0;
  let sequence = 0;

  const base = () => ({
    schema_version: schemaVersion,
    review_execution_id: executionId,
    review_id: currentReviewId,
    recorded_at: iso(),
    source: { adapter: 'faster-browser', method: 'instrumentation', confidence: 'derived', reference: null },
    quality: { completeness: 'complete', missing: [], notes: [] },
    accounting: { scope: 'operation', counted: true }
  });

  function record(eventType, occurredAt, measurements, extra = {}) {
    const started = nowMs();
    const event = {
      ...base(),
      event_type: eventType,
      event_id: resourceEventId({
        event_type: eventType, review_execution_id: executionId, sequence: sequence++, occurred_at: occurredAt,
        measurements
      }),
      occurred_at: occurredAt,
      measurements,
      ...extra
    };
    if (eventList.length >= maxEvents) {
      dropped++;
    } else if (!seen.has(event.event_id)) {
      seen.add(event.event_id);
      eventList.push(event);
    }
    overheadMs += nowMs() - started;
    return event;
  }

  function addEvent(event) {
    if (!event || typeof event !== 'object') throw new Error('Resource event must be an object.');
    if (event.review_execution_id && event.review_execution_id !== executionId) {
      throw new Error('Resource event belongs to a different review execution.');
    }
    const id = event.event_id;
    if (!id) throw new Error('Resource event is missing event_id.');
    if (seen.has(id)) return false;
    if (eventList.length >= maxEvents) {
      dropped++;
      return false;
    }
    seen.add(id);
    eventList.push(clone(event));
    summarizeEvent(event);
    return true;
  }

  function summarizeEvent(event) {
    const m = event.measurements || {};
    if (event.event_type === 'github-request') {
      const g = m.github || {};
      summary.github.requests++;
      const type = g.request_type || 'other';
      summary.github.by_type[type] = (summary.github.by_type[type] || 0) + 1;
      const statusKey = g.status == null ? 'network-error' : String(g.status);
      summary.github.statuses[statusKey] = (summary.github.statuses[statusKey] || 0) + 1;
      if (typeof g.response_bytes === 'number' && Number.isFinite(g.response_bytes)) summary.github.response_bytes = (summary.github.response_bytes ?? 0) + g.response_bytes;
      if (typeof g.decoded_bytes === 'number' && Number.isFinite(g.decoded_bytes)) summary.github.decoded_bytes = (summary.github.decoded_bytes ?? 0) + g.decoded_bytes;
      if (g.retry_count > 0) summary.github.retries++;
      if (g.rate_limit_hit) summary.github.rate_limit_hits++;
      if (!g.ok) summary.github.failures++;
      if (typeof g.duration_ms === 'number' && Number.isFinite(g.duration_ms)) summary.github.duration_ms = (summary.github.duration_ms ?? 0) + g.duration_ms;
    } else if (event.event_type === 'cache') {
      if (m.cache?.hit) summary.github.cache_hits++; else summary.github.cache_misses++;
    } else if (event.event_type === 'evidence-processing') {
      const p = m.processing || {};
      summary.evidence.runs++;
      for (const key of ['documents', 'document_bytes', 'rules', 'questions', 'candidates', 'duplicates_removed', 'negated_hints', 'normative_hints', 'contradiction_hints']) {
        if (typeof p[key] === 'number' && Number.isFinite(p[key])) summary.evidence[key] += p[key];
      }
      if (typeof p.duration_ms === 'number' && Number.isFinite(p.duration_ms)) summary.evidence.duration_ms = (summary.evidence.duration_ms ?? 0) + p.duration_ms;
      for (const [key, value] of Object.entries(p.source_categories || {})) {
        if (typeof value === 'number') summary.evidence.source_categories[key] = (summary.evidence.source_categories[key] || 0) + value;
      }
    } else if (event.event_type === 'webmcp-invocation') {
      const t = m.tools || {};
      summary.webmcp.invocations++;
      const tool = t.tool || 'unknown';
      summary.webmcp.by_tool[tool] = (summary.webmcp.by_tool[tool] || 0) + 1;
      if (!t.success) summary.webmcp.failures++;
      if (t.repeated) summary.webmcp.repeated_reads++;
      for (const key of ['input_bytes', 'output_bytes']) {
        if (typeof t[key] === 'number' && Number.isFinite(t[key])) summary.webmcp[key] = (summary.webmcp[key] ?? 0) + t[key];
      }
      if (typeof t.evidence_items === 'number' && Number.isFinite(t.evidence_items)) summary.webmcp.evidence_items += t.evidence_items;
      if (typeof t.duration_ms === 'number' && Number.isFinite(t.duration_ms)) summary.webmcp.duration_ms = (summary.webmcp.duration_ms ?? 0) + t.duration_ms;
    } else if (event.event_type === 'prompt-generated' || event.event_type === 'prompt-downloaded') {
      const p = m.prompt || {};
      if (p.action === 'downloaded') summary.prompts.downloaded++; else summary.prompts.generated++;
      if (typeof p.bytes === 'number' && Number.isFinite(p.bytes)) summary.prompts.bytes += p.bytes;
      if (p.truncated) summary.prompts.truncated++;
      if (p.hash && !summary.prompts.hashes.includes(p.hash)) {
        summary.prompts.hashes.push(p.hash);
        if (summary.prompts.hashes.length > 10) summary.prompts.hashes.shift();
      }
    } else if (event.event_type === 'inventory' || event.event_type === 'retrieval') {
      const r = m.retrieval || m.inventory || {};
      for (const key of ['documents_discovered', 'documents_retrieved', 'code_retrieved', 'documents_skipped', 'issues_retrieved', 'pull_requests_retrieved']) {
        if (typeof r[key] === 'number' && Number.isFinite(r[key])) summary.retrieval[key] += r[key];
      }
    } else if (event.event_type === 'export') {
      const e = m.export || {};
      if (e.format && Object.prototype.hasOwnProperty.call(summary.exports, e.format)) summary.exports[e.format]++;
      if (typeof e.bytes === 'number' && Number.isFinite(e.bytes)) summary.exports.bytes += e.bytes;
    } else if (event.event_type === 'ai-usage') {
      addAISummary(event);
    } else if (event.event_type === 'codecarbon-measurement') {
      addLocalSummary(event);
    }
  }

  function addAISummary(event) {
    if (event.accounting?.counted === false) return;
    summary.ai.events++;
    const scope = event.usage_scope || event.accounting?.scope;
    if (scope === 'session') summary.ai.sessions++; else summary.ai.requests++;
    const tokens = event.measurements?.tokens || event.tokens;
    if (!tokens) { summary.ai.token_missing = true; return; }
    for (const key of Object.keys(summary.ai.token_sums)) {
      const value = tokens[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        summary.ai.token_sums[key] = (summary.ai.token_sums[key] ?? 0) + value;
        summary.ai.token_counts[key]++;
      } else {
        summary.ai.token_missing = true;
      }
    }
    const requests = tokens.model_requests;
    if (typeof requests === 'number' && Number.isFinite(requests)) summary.ai.model_requests += requests;
  }

  function addLocalSummary(event) {
    summary.local.measurements++;
    const energy = event.measurements?.energy;
    const carbon = event.measurements?.carbon;
    const total = energy?.total_wh;
    if (typeof total === 'number' && Number.isFinite(total)) summary.local.energy_wh = (summary.local.energy_wh ?? 0) + total;
    const emissions = carbon?.total_gco2e;
    if (typeof emissions === 'number' && Number.isFinite(emissions)) summary.local.carbon_gco2e = (summary.local.carbon_gco2e ?? 0) + emissions;
    const duration = event.duration_ms;
    if (typeof duration === 'number' && Number.isFinite(duration)) summary.local.duration_ms = (summary.local.duration_ms ?? 0) + duration;
    const mode = event.measurements?.environment?.tracking_mode;
    if (mode) summary.local.tracking_modes[mode] = (summary.local.tracking_modes[mode] || 0) + 1;
    const boundary = event.measurements?.energy?.boundary;
    if (boundary) summary.local.boundaries[boundary] = (summary.local.boundaries[boundary] || 0) + 1;
    if (event.measurements?.energy?.gpu_measured === true) summary.local.gpu_measured = true;
  }

  function recordGithubRequest({
    requestType = 'other', status = null, ok = false, durationMs = null, responseBytes = null,
    decodedBytes = null, retryCount = 0, rateLimitHit = false, cacheHit = false
  } = {}) {
    summary.github.requests++;
    summary.github.by_type[requestType] = (summary.github.by_type[requestType] || 0) + 1;
    const statusKey = status == null ? 'network-error' : String(status);
    summary.github.statuses[statusKey] = (summary.github.statuses[statusKey] || 0) + 1;
    if (typeof responseBytes === 'number' && Number.isFinite(responseBytes)) {
      summary.github.response_bytes = (summary.github.response_bytes ?? 0) + responseBytes;
    }
    if (typeof decodedBytes === 'number' && Number.isFinite(decodedBytes)) {
      summary.github.decoded_bytes = (summary.github.decoded_bytes ?? 0) + decodedBytes;
    }
    if (retryCount > 0) summary.github.retries++;
    if (rateLimitHit) summary.github.rate_limit_hits++;
    if (!ok) summary.github.failures++;
    if (typeof durationMs === 'number' && Number.isFinite(durationMs)) {
      summary.github.duration_ms = (summary.github.duration_ms ?? 0) + durationMs;
    }
    record('github-request', iso(), {
      github: {
        request_type: requestType, status, ok, duration_ms: durationMs, response_bytes: responseBytes,
        decoded_bytes: decodedBytes, cache_hit: Boolean(cacheHit), retry_count: retryCount,
        rate_limit_hit: Boolean(rateLimitHit)
      }
    });
  }

  function recordCache({ kind = 'unknown', hit = false, bytes = null } = {}) {
    if (hit) summary.github.cache_hits++; else summary.github.cache_misses++;
    record('cache', iso(), { cache: { kind, hit: Boolean(hit), bytes } });
  }

  function recordInventory(inventory = {}) {
    const data = {
      documents_discovered: typeof inventory.discovered === 'number' ? inventory.discovered : 0,
      documents_retrieved: 0,
      code_retrieved: 0,
      documents_skipped: (inventory.skippedLarge || 0) + (inventory.skippedUnsupported || 0) + (inventory.skippedEmpty || 0),
      issues_retrieved: 0,
      pull_requests_retrieved: 0
    };
    summary.retrieval.documents_discovered += data.documents_discovered;
    summary.retrieval.documents_skipped += data.documents_skipped;
    record('inventory', iso(), { inventory: data });
  }

  function recordRetrieval({ documents = 0, code = 0, issues = 0, pullRequests = 0 } = {}) {
    const data = {
      documents_discovered: 0,
      documents_retrieved: Number.isFinite(documents) ? documents : 0,
      code_retrieved: Number.isFinite(code) ? code : 0,
      documents_skipped: 0,
      issues_retrieved: Number.isFinite(issues) ? issues : 0,
      pull_requests_retrieved: Number.isFinite(pullRequests) ? pullRequests : 0
    };
    summary.retrieval.documents_retrieved += data.documents_retrieved;
    summary.retrieval.code_retrieved += data.code_retrieved;
    summary.retrieval.issues_retrieved += data.issues_retrieved;
    summary.retrieval.pull_requests_retrieved += data.pull_requests_retrieved;
    record('retrieval', iso(), { retrieval: data });
  }

  function recordExport({ format = 'json', bytes = null } = {}) {
    const key = ['json', 'markdown', 'resource'].includes(format) ? format : 'resource';
    summary.exports[key]++;
    if (typeof bytes === 'number' && Number.isFinite(bytes)) summary.exports.bytes += bytes;
    record('export', iso(), { export: { format: key, bytes } });
  }

  function recordEvidenceProcessing(stats = {}) {
    summary.evidence.runs++;
    for (const key of ['documents', 'document_bytes', 'rules', 'questions', 'candidates', 'duplicates_removed', 'negated_hints', 'normative_hints', 'contradiction_hints']) {
      if (typeof stats[key] === 'number' && Number.isFinite(stats[key])) summary.evidence[key] += stats[key];
    }
    if (typeof stats.duration_ms === 'number' && Number.isFinite(stats.duration_ms)) {
      summary.evidence.duration_ms = (summary.evidence.duration_ms ?? 0) + stats.duration_ms;
    }
    if (stats.source_categories && typeof stats.source_categories === 'object') {
      for (const [key, value] of Object.entries(stats.source_categories)) {
        if (typeof value === 'number') summary.evidence.source_categories[key] = (summary.evidence.source_categories[key] || 0) + value;
      }
    }
    record('evidence-processing', iso(), { processing: { ...stats } });
  }

  function recordWebmcp({
    tool, questionId = null, durationMs = null, inputBytes = null, outputBytes = null,
    evidenceItems = null, success = true, truncated = false, repeated = false, key = null
  } = {}) {
    const starts = key && webmcpKeys.has(key);
    const isRepeated = Boolean(repeated || starts);
    if (key) webmcpKeys.add(key);
    summary.webmcp.invocations++;
    summary.webmcp.by_tool[tool] = (summary.webmcp.by_tool[tool] || 0) + 1;
    if (!success) summary.webmcp.failures++;
    if (isRepeated) summary.webmcp.repeated_reads++;
    if (typeof inputBytes === 'number' && Number.isFinite(inputBytes)) summary.webmcp.input_bytes = (summary.webmcp.input_bytes ?? 0) + inputBytes;
    if (typeof outputBytes === 'number' && Number.isFinite(outputBytes)) summary.webmcp.output_bytes = (summary.webmcp.output_bytes ?? 0) + outputBytes;
    if (typeof evidenceItems === 'number' && Number.isFinite(evidenceItems)) summary.webmcp.evidence_items += evidenceItems;
    if (typeof durationMs === 'number' && Number.isFinite(durationMs)) summary.webmcp.duration_ms = (summary.webmcp.duration_ms ?? 0) + durationMs;
    record('webmcp-invocation', iso(), {
      tools: {
        tool, question_id: questionId, invocations: 1, input_bytes: inputBytes, output_bytes: outputBytes,
        evidence_items: evidenceItems, duration_ms: durationMs, success: Boolean(success),
        truncated: Boolean(truncated), repeated: isRepeated
      }
    });
  }

  function recordPrompt(event) {
    if (!event) throw new Error('Prompt event is required.');
    addEvent(event);
  }

  function attachReview(review) {
    if (!review || typeof review !== 'object') return;
    if (review.reviewExecutionId && review.reviewExecutionId !== executionId) {
      throw new Error('Telemetry execution does not match the review.');
    }
    if (review.reviewId) currentReviewId = review.reviewId;
  }

  function currentSummary() {
    const result = clone(summary);
    for (const key of Object.keys(result.ai.token_sums)) {
      if (result.ai.token_counts[key] === 0 || result.ai.token_counts[key] < result.ai.events) result.ai.token_sums[key] = null;
    }
    result.ai.tokens_complete = result.ai.events > 0 && Object.keys(result.ai.token_sums).every(key => result.ai.token_counts[key] === result.ai.events);
    result.ai.token_basis = result.ai.events ? (result.ai.tokens_complete ? 'provider-reported (imported)' : 'partial') : 'unavailable';
    return result;
  }

  function snapshot({ includeEvents = true } = {}) {
    const started = nowMs();
    const snapshotSummary = currentSummary();
    const events = includeEvents ? eventList.map(clone) : [];
    const result = {
      schema_version: schemaVersion,
      generated_at: iso(),
      review_id: currentReviewId,
      review_execution_id: executionId,
      method,
      app,
      summary: snapshotSummary,
      events,
      quality: {
        completeness: dropped ? 'partial' : 'complete',
        missing: [],
        notes: [
          'Counters and wall-clock durations are observations, not CPU time or energy measurements.',
          'Resource metadata never includes prompts, responses, reviewer identity or local paths.'
        ]
      },
      monitoring: {
        events: eventList.length,
        dropped_events: dropped,
        events_bytes: includeEvents ? byteLength(JSON.stringify(events)) : 0,
        collector_overhead_ms: Math.round(overheadMs * 1000) / 1000,
        snapshot_ms: 0
      }
    };
    if (dropped) result.quality.notes.push('The bounded event buffer overflowed; summary counters remain complete but event-level evidence is partial.');
    result.monitoring.snapshot_ms = Math.round((nowMs() - started) * 1000) / 1000;
    return result;
  }

  // Hydrate an existing saved review's events without re-counting a second time.
  for (const event of Array.isArray(events) ? events : []) {
    try { addEvent(event); } catch { /* an incompatible saved resource section must not break the review */ }
  }

  return {
    reviewExecutionId: executionId,
    get reviewId() { return currentReviewId; },
    get events() { return eventList.map(clone); },
    get summary() { return currentSummary(); },
    attachReview,
    recordGithubRequest,
    recordCache,
    recordInventory,
    recordRetrieval,
    recordExport,
    recordEvidenceProcessing,
    recordWebmcp,
    recordPrompt,
    addEvent,
    snapshot
  };
}

/** Stable key for detecting a repeated read against unchanged review state. */
export function webmcpInvocationKey({ tool, input = {}, review = null } = {}) {
  return stableStringify({
    tool, input, execution: review?.reviewExecutionId || null,
    revision: Number.isFinite(review?.reviewRevision) ? review.reviewRevision : 0
  });
}
