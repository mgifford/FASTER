/**
 * CLEER-compatible energy estimation with explicit coverage and uncertainty.
 *
 * What CLEER actually publishes (data schema v1.1.0): per-session energy and
 * carbon figures for six fixed workloads, with means and standard deviations.
 * It does **not** publish per-token intensities or the token counts behind each
 * workload. This module therefore:
 *
 *   1. validates an imported CLEER `models.json` and estimates session energy
 *      only when the imported usage record is explicitly session-scoped;
 *   2. refuses to turn request-level token counts into a CLEER estimate;
 *   3. supports a separate, explicitly labelled `token-intensity` factor dataset
 *      for methods that do publish per-token coefficients.
 *
 * It never invents a lower/upper bound, never treats a standard deviation as a
 * confidence interval, and never applies PUE to CLEER facility energy.
 */

import { sha256Hex } from './resource-ids.js';

export const CLEER_ESTIMATOR_VERSION = '1.0.0';
export const CLEER_SESSION_METHOD = 'cleer-session-v1';
export const TOKEN_INTENSITY_METHOD = 'token-intensity-v1';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const nonNegative = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const stableModelName = name => String(name ?? '').normalize('NFKC').toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

const MODEL_MATCH_STATES = Object.freeze([
  'exact', 'documented_alias', 'explicit_proxy', 'ambiguous', 'unsupported', 'unknown'
]);

const r2 = value => (value == null ? null : Math.round(value * 1e6) / 1e6);

/** Metadata that must travel with any estimate. */
export function datasetMetadata(dataset, { checksum = null, license = null } = {}) {
  return {
    schema_version: dataset?.schemaVersion || null,
    data_updated: dataset?.dataUpdated || null,
    generated_at: dataset?.generatedAt || null,
    publication_date: dataset?.publication_date || dataset?.dataUpdated || null,
    source_url: dataset?.source_url || 'https://github.com/sustainableaigroup/CLEER',
    methodology: dataset?.methodology || null,
    scenario: dataset?.scenario || null,
    license: license || dataset?.license || null,
    checksum: checksum || dataset?.sha256 || null,
    model_count: Array.isArray(dataset?.models) ? dataset.models.length : 0,
    units: dataset?.units || 'per session',
    boundary: dataset?.boundary || 'cleer-dashboard-session-facility',
    workloads: isObject(dataset?.workloads) ? Object.keys(dataset.workloads) : []
  };
}

/**
 * Validate a CLEER dashboard dataset. This is intentionally stricter than a
 * plain JSON parse but does not claim to be the upstream JSON Schema.
 */
export function validateCleerDataset(dataset, { rawText = null, expectedChecksum = null, license = null } = {}) {
  const errors = [];
  if (!isObject(dataset)) return { ok: false, errors: ['dataset must be an object'], metadata: null };
  if (typeof dataset.schemaVersion !== 'string' || !/^1\.\d+\.\d+/.test(dataset.schemaVersion)) errors.push('schemaVersion must be a 1.x semantic version');
  if (!isObject(dataset.methodology) || typeof dataset.methodology.engine !== 'string') errors.push('methodology.engine is required');
  if (!isObject(dataset.scenario)) errors.push('scenario is required');
  if (!Array.isArray(dataset.models) || !dataset.models.length) errors.push('models array is required');
  const names = new Set();
  const normalizedNames = new Map();
  for (const [index, model] of (Array.isArray(dataset.models) ? dataset.models : []).entries()) {
    if (!isObject(model)) { errors.push(`models[${index}] must be an object`); continue; }
    if (typeof model.name !== 'string' || !model.name.trim()) errors.push(`models[${index}].name is required`);
    else {
      if (names.has(model.name)) errors.push(`duplicate model name: ${model.name}`);
      names.add(model.name);
      const key = stableModelName(model.name);
      if (normalizedNames.has(key)) errors.push(`model names collide after normalization: ${model.name}`);
      normalizedNames.set(key, model.name);
    }
    if (!isObject(model.results)) { errors.push(`${model.name}: results object is required`); continue; }
    for (const [workload, result] of Object.entries(model.results)) {
      if (!isObject(result)) { errors.push(`${model.name}/${workload}: result must be an object`); continue; }
      const energy = result.energy_wh;
      if (!isObject(energy) || nonNegative(energy.mean) == null) errors.push(`${model.name}/${workload}: energy_wh.mean is required`);
      if (energy && energy.sd !== null && energy.sd !== undefined && nonNegative(energy.sd) == null) errors.push(`${model.name}/${workload}: energy_wh.sd must be non-negative or null`);
      const carbon = result.carbon_gco2e;
      if (!isObject(carbon) || nonNegative(carbon.mean) == null) errors.push(`${model.name}/${workload}: carbon_gco2e.mean is required`);
      if (carbon && carbon.sd !== null && carbon.sd !== undefined && nonNegative(carbon.sd) == null) errors.push(`${model.name}/${workload}: carbon_gco2e.sd must be non-negative or null`);
      const components = result.energy_components_wh;
      if (components && isObject(components) && energy && nonNegative(energy.mean) != null) {
        const sum = ['accelerator', 'host', 'idle', 'cooling'].map(key => nonNegative(components[key]) ?? 0).reduce((a, b) => a + b, 0);
        if (Math.abs(sum - energy.mean) > Math.max(1e-6, Math.abs(energy.mean) * 1e-6)) errors.push(`${model.name}/${workload}: energy components do not sum to total`);
      }
      const carbonComponents = result.carbon_components_gco2e;
      if (carbonComponents && isObject(carbonComponents) && carbon && nonNegative(carbon.mean) != null) {
        const sum = ['operational', 'embodied', 'construction'].map(key => nonNegative(carbonComponents[key]) ?? 0).reduce((a, b) => a + b, 0);
        if (Math.abs(sum - carbon.mean) > Math.max(1e-6, Math.abs(carbon.mean) * 1e-6)) errors.push(`${model.name}/${workload}: carbon components do not sum to total`);
      }
    }
  }
  let checksum = null;
  if (rawText != null) {
    checksum = sha256Hex(String(rawText));
    if (expectedChecksum && checksum !== expectedChecksum) errors.push('dataset checksum does not match the expected checksum');
  }
  return {
    ok: errors.length === 0,
    errors,
    checksum,
    metadata: errors.length ? null : datasetMetadata(dataset, { checksum, license })
  };
}

/** Validate the FASTER token-intensity import format (not a CLEER dataset). */
export function validateTokenIntensityDataset(dataset, { rawText = null, expectedChecksum = null } = {}) {
  const errors = [];
  if (!isObject(dataset)) return { ok: false, errors: ['dataset must be an object'], metadata: null, checksum: null };
  if (dataset.kind !== 'token-intensity') errors.push('kind must be "token-intensity"');
  if (typeof dataset.schemaVersion !== 'string' || !/^1\.\d+\.\d+/.test(dataset.schemaVersion)) errors.push('schemaVersion must be a 1.x semantic version');
  if (!isObject(dataset.methodology)) errors.push('methodology is required');
  else {
    for (const key of ['name', 'version', 'source_url', 'license', 'boundary']) {
      if (typeof dataset.methodology[key] !== 'string' || !dataset.methodology[key]) errors.push(`methodology.${key} is required`);
    }
  }
  if (!Array.isArray(dataset.models) || !dataset.models.length) errors.push('models array is required');
  const ids = new Set();
  for (const [index, model] of (Array.isArray(dataset.models) ? dataset.models : []).entries()) {
    if (!isObject(model) || typeof model.id !== 'string' || !model.id) { errors.push(`models[${index}].id is required`); continue; }
    if (ids.has(model.id)) errors.push(`duplicate model id: ${model.id}`);
    ids.add(model.id);
    if (!isObject(model.factors)) { errors.push(`${model.id}: factors object is required`); continue; }
    for (const key of ['uncached_input_wh_per_token', 'output_wh_per_token']) {
      if (nonNegative(model.factors[key]) == null) errors.push(`${model.id}: factors.${key} is required`);
    }
    for (const key of ['cache_read_wh_per_token', 'cache_creation_wh_per_token']) {
      if (model.factors[key] != null && nonNegative(model.factors[key]) == null) errors.push(`${model.id}: factors.${key} must be non-negative or null`);
    }
    if (model.uncertainty_sd != null) {
      if (!isObject(model.uncertainty_sd)) errors.push(`${model.id}: uncertainty_sd must be an object`);
      else {
        for (const [key, value] of Object.entries(model.uncertainty_sd)) {
          if (nonNegative(value) == null) errors.push(`${model.id}: uncertainty_sd.${key} must be non-negative`);
        }
      }
    }
  }
  let checksum = null;
  if (rawText != null) {
    checksum = sha256Hex(String(rawText));
    if (expectedChecksum && checksum !== expectedChecksum) errors.push('dataset checksum does not match the expected checksum');
  }
  return {
    ok: errors.length === 0,
    errors,
    checksum,
    metadata: errors.length ? null : {
      schema_version: dataset.schemaVersion,
      publication_date: dataset.methodology?.publication_date || null,
      source_url: dataset.methodology?.source_url || null,
      methodology: dataset.methodology,
      license: dataset.methodology?.license || null,
      checksum,
      model_count: dataset.models.length,
      units: dataset.units || 'Wh per token',
      boundary: dataset.methodology?.boundary || null
    }
  };
}

export function detectFactorDataset(dataset) {
  if (!isObject(dataset)) return 'unknown';
  if (dataset.kind === 'token-intensity') return 'token-intensity';
  if (Array.isArray(dataset.models) && dataset.models.some(model => isObject(model?.results))) return 'cleer-session';
  return 'unknown';
}

/**
 * Match a provider model identifier to a dataset model using documented
 * normalization only. Never silently substitutes a different model.
 */
export function matchModel(dataset, requested, { aliases = {}, explicitProxy = null } = {}) {
  const wanted = String(requested ?? '').trim();
  const models = Array.isArray(dataset?.models) ? dataset.models : [];
  if (!wanted) return { state: 'unknown', requested: null, matched: null, candidates: [], reason: 'No model identifier was supplied.' };
  if (!models.length) return { state: 'unknown', requested: wanted, matched: null, candidates: [], reason: 'Dataset contains no models.' };
  const key = stableModelName(wanted);
  const exact = models.filter(model => stableModelName(model.name || model.id) === key);
  if (exact.length === 1) {
    return { state: 'exact', requested: wanted, matched: exact[0].name || exact[0].id, candidates: exact.map(model => model.name || model.id), reason: 'Normalized model name matched exactly.' };
  }
  if (exact.length > 1) {
    return { state: 'ambiguous', requested: wanted, matched: null, candidates: exact.map(model => model.name || model.id), reason: 'Several dataset models normalize to the same name.' };
  }
  const aliasTarget = aliases[wanted] || aliases[key] || Object.entries(aliases).find(([alias]) => stableModelName(alias) === key)?.[1];
  if (aliasTarget) {
    const aliasMatch = models.filter(model => (model.name || model.id) === aliasTarget || stableModelName(model.name || model.id) === stableModelName(aliasTarget));
    if (aliasMatch.length === 1) {
      return { state: 'documented_alias', requested: wanted, matched: aliasMatch[0].name || aliasMatch[0].id, candidates: [aliasMatch[0].name || aliasMatch[0].id], reason: `Documented alias maps to ${aliasMatch[0].name || aliasMatch[0].id}.` };
    }
    return { state: 'ambiguous', requested: wanted, matched: null, candidates: aliasMatch.map(model => model.name || model.id), reason: 'Documented alias is ambiguous.' };
  }
  if (explicitProxy) {
    const proxyTarget = typeof explicitProxy === 'string' ? explicitProxy : explicitProxy[wanted] || explicitProxy[key];
    if (proxyTarget) {
      const proxyMatch = models.filter(model => (model.name || model.id) === proxyTarget || stableModelName(model.name || model.id) === stableModelName(proxyTarget));
      if (proxyMatch.length === 1) {
        return { state: 'explicit_proxy', requested: wanted, matched: proxyMatch[0].name || proxyMatch[0].id, candidates: [proxyMatch[0].name || proxyMatch[0].id], reason: `Explicit reviewer-supplied proxy: ${proxyMatch[0].name || proxyMatch[0].id}.` };
      }
    }
  }
  return { state: 'unsupported', requested: wanted, matched: null, candidates: [], reason: 'No exact or documented model match. No substitute model was chosen.' };
}

/** Estimate one CLEER session. Request-level usage is explicitly refused. */
export function estimateCleerSession({
  dataset, model, workload, usageScope = 'request', aliases = {}, explicitProxy = null, license = null
} = {}) {
  const validation = validateCleerDataset(dataset);
  if (!validation.ok) throw new Error(`Invalid CLEER dataset: ${validation.errors.slice(0, 4).join('; ')}`);
  const match = matchModel(dataset, model, { aliases, explicitProxy });
  if (usageScope !== 'session') {
    return {
      status: 'unsupported',
      method: CLEER_SESSION_METHOD,
      match,
      reason: 'CLEER publishes per-session energy for fixed workloads, not per-token intensities. Request-level usage cannot be converted without inventing coefficients.',
      coverage: { supported: false, reason: 'cleer-session-only' }
    };
  }
  if (!['exact', 'documented_alias', 'explicit_proxy'].includes(match.state)) {
    return { status: 'unsupported', method: CLEER_SESSION_METHOD, match, reason: match.reason, coverage: { supported: false, reason: match.state } };
  }
  const matchedModel = dataset.models.find(item => (item.name || item.id) === match.matched);
  if (!matchedModel || !isObject(matchedModel.results)) {
    return { status: 'unsupported', method: CLEER_SESSION_METHOD, match, reason: 'Matched model has no results.', coverage: { supported: false } };
  }
  if (!workload || !isObject(matchedModel.results[workload])) {
    return {
      status: 'unsupported', method: CLEER_SESSION_METHOD, match,
      reason: `CLEER dataset has no result for workload "${workload || '(missing)'}".`,
      available_workloads: Object.keys(matchedModel.results).sort(),
      coverage: { supported: false, reason: 'unknown-workload' }
    };
  }
  const result = matchedModel.results[workload];
  const energy = result.energy_wh;
  const carbon = result.carbon_gco2e;
  return {
    status: 'estimated',
    method: CLEER_SESSION_METHOD,
    estimator_version: CLEER_ESTIMATOR_VERSION,
    match,
    model: matchedModel.name || matchedModel.id,
    workload,
    usage_scope: 'session',
    boundary: 'cleer-dashboard-session-facility',
    energy_wh: {
      mean: num(energy.mean),
      standard_deviation: num(energy.sd),
      lower: null,
      upper: null,
      basis: 'estimated',
      components: result.energy_components_wh || null
    },
    carbon_gco2e: carbon ? {
      mean: num(carbon.mean),
      standard_deviation: num(carbon.sd),
      lower: null,
      upper: null,
      basis: 'estimated',
      components: result.carbon_components_gco2e || null
    } : null,
    confidence: matchedModel.confidence ?? null,
    estimation_basis: matchedModel.estimation_basis || null,
    serving: matchedModel.serving || null,
    hardware: matchedModel.hardware || null,
    scenario: dataset.scenario || null,
    dataset: datasetMetadata(dataset, { license }),
    tokens: {
      basis: 'unavailable',
      note: 'CLEER does not publish the token counts behind a workload or per-token intensities.'
    },
    assumptions: [
      'The imported usage record is one complete session matching the selected CLEER workload.',
      'CLEER energy is total facility energy for one session; no additional PUE is applied.',
      'The published standard deviation is not a confidence interval.',
      'The result is a central estimate under the dataset scenario, not a measurement of this review.'
    ],
    coverage: { supported: true, sessions: 1, requests: 0, complete: true }
  };
}

function tokenFactor(model, key) {
  const value = model?.factors?.[key];
  return nonNegative(value);
}
function tokenSd(model, key) {
  const value = model?.uncertainty_sd?.[key];
  return nonNegative(value);
}

function groupTokenEvents(events, dataset, aliases, explicitProxy) {
  const groups = new Map();
  const unsupported = [];
  const incomplete = [];
  for (const event of events) {
    const tokens = event.tokens || event.measurements?.tokens || null;
    const requested = event.model?.resolved || event.model?.requested || null;
    const match = matchModel(dataset, requested, { aliases, explicitProxy });
    if (!['exact', 'documented_alias', 'explicit_proxy'].includes(match.state)) {
      unsupported.push({ event_id: event.event_id, requested, match });
      continue;
    }
    const model = dataset.models.find(item => (item.id || item.name) === match.matched);
    if (!tokens) { incomplete.push({ event_id: event.event_id, reason: 'missing tokens' }); continue; }
    const output = num(tokens.output);
    const reasoning = num(tokens.reasoning) ?? 0;
    const reasoningKnownIncluded = typeof tokens.reasoning_included_in_output === 'boolean';
    const effectiveOutput = output == null ? null : output + (reasoningKnownIncluded && tokens.reasoning_included_in_output === false ? reasoning : 0);
    const uncached = num(tokens.uncached_input);
    const cacheRead = num(tokens.cache_read);
    const cacheCreation = num(tokens.cache_creation);
    if (uncached == null || effectiveOutput == null) {
      incomplete.push({ event_id: event.event_id, reason: 'missing uncached input or output tokens' });
      continue;
    }
    if (num(tokens.reasoning) != null && num(tokens.reasoning) > 0 && !reasoningKnownIncluded) {
      incomplete.push({ event_id: event.event_id, reason: 'reasoning inclusion in output is unknown' });
      continue;
    }
    const key = model.id || model.name;
    const group = groups.get(key) || { model, uncached: 0, cacheRead: 0, cacheCreation: 0, output: 0, events: 0, partial: false };
    group.uncached += uncached;
    group.cacheRead += cacheRead ?? 0;
    group.cacheCreation += cacheCreation ?? 0;
    group.output += effectiveOutput;
    group.events++;
    if (cacheRead == null && tokenFactor(model, 'cache_read_wh_per_token') != null) group.partial = true;
    if (cacheCreation != null && cacheCreation > 0 && tokenFactor(model, 'cache_creation_wh_per_token') == null) group.partial = true;
    groups.set(key, group);
  }
  return { groups, unsupported, incomplete };
}

/**
 * Estimate request-level energy from a token-intensity dataset. This is not a
 * CLEER estimate and must always be labelled with its own methodology metadata.
 */
export function estimateTokenIntensity({ dataset, events, aliases = {}, explicitProxy = null } = {}) {
  const validation = validateTokenIntensityDataset(dataset);
  if (!validation.ok) throw new Error(`Invalid token-intensity dataset: ${validation.errors.slice(0, 4).join('; ')}`);
  const list = Array.isArray(events) ? events.filter(event => event?.event_type === 'ai-usage' && event.accounting?.counted !== false) : [];
  if (!list.length) {
    return {
      status: 'unavailable', method: TOKEN_INTENSITY_METHOD,
      energy_wh: { mean: null, standard_deviation: null, lower: null, upper: null, basis: 'unavailable' },
      coverage: { requests: 0, supported: 0, estimated: 0, unestimated: 0, coverage: null },
      reason: 'No counted request-level AI usage records were supplied.'
    };
  }
  const { groups, unsupported, incomplete } = groupTokenEvents(list, dataset, aliases, explicitProxy);
  let total = 0;
  let variance = 0;
  const byModel = [];
  for (const group of groups.values()) {
    const model = group.model;
    const terms = [
      ['uncached_input_wh_per_token', group.uncached],
      ['cache_read_wh_per_token', group.cacheRead],
      ['cache_creation_wh_per_token', group.cacheCreation],
      ['output_wh_per_token', group.output]
    ];
    let energy = 0;
    let modelVariance = 0;
    for (const [key, tokens] of terms) {
      const factor = tokenFactor(model, key);
      if (tokens <= 0) continue;
      if (factor == null) { group.partial = true; continue; }
      energy += tokens * factor;
      const sd = tokenSd(model, key);
      if (sd != null) modelVariance += (tokens * sd) ** 2;
    }
    total += energy;
    variance += modelVariance;
    byModel.push({
      model: model.id || model.name,
      events: group.events,
      energy_wh: r2(energy),
      standard_deviation_wh: group.partial ? null : r2(Math.sqrt(modelVariance)),
      partial: group.partial,
      tokens: { uncached_input: group.uncached, cache_read: group.cacheRead, cache_creation: group.cacheCreation, output: group.output }
    });
  }
  const estimated = [...groups.values()].reduce((sum, group) => sum + group.events, 0);
  const unestimated = unsupported.length + incomplete.length;
  return {
    status: estimated && !unestimated && !byModel.some(model => model.partial) ? 'estimated' : estimated ? 'partial' : 'unsupported',
    method: TOKEN_INTENSITY_METHOD,
    estimator_version: CLEER_ESTIMATOR_VERSION,
    energy_wh: {
      mean: r2(total),
      standard_deviation: byModel.some(model => model.partial) ? null : r2(Math.sqrt(variance)),
      lower: null,
      upper: null,
      basis: 'estimated'
    },
    by_model: byModel,
    dataset: validation.metadata,
    coverage: {
      requests: list.length,
      supported: list.length - unsupported.length,
      estimated,
      unestimated,
      coverage: list.length ? estimated / list.length : null,
      unsupported_models: [...new Set(unsupported.map(item => item.requested).filter(Boolean))],
      incomplete: incomplete.slice(0, 20)
    },
    assumptions: [
      'Coefficients are model-specific and expressed in Wh per token; the dataset and its units are imported explicitly.',
      'Uncertainty is combined per model and token category, assuming perfect correlation across requests for the same coefficient and independence across categories/models. This is not a confidence interval.',
      'Missing cache-creation factors are not reclassified as cache reads.',
      'A partial result covers only the categories and requests that could be estimated.'
    ]
  };
}

/**
 * Dispatch an estimate for an imported dataset. This is the function review and
 * evaluation tooling should call; it preserves the CLEER limit on request-level
 * data and never adds CLEER and token-intensity estimates for the same workload.
 */
export function estimateAIEnergy({ dataset, events, aliases = {}, explicitProxy = null, license = null } = {}) {
  const kind = detectFactorDataset(dataset);
  if (kind === 'token-intensity') return estimateTokenIntensity({ dataset, events, aliases, explicitProxy });
  if (kind === 'cleer-session') {
    const list = (Array.isArray(events) ? events : []).filter(event => event?.event_type === 'ai-usage' && event.accounting?.counted !== false);
    const sessions = list.filter(event => event.usage_scope === 'session' && event.workload);
    const requests = list.filter(event => event.usage_scope !== 'session');
    if (!sessions.length) {
      return {
        status: 'unsupported',
        method: CLEER_SESSION_METHOD,
        reason: 'CLEER provides per-session figures only. No session-scoped record with a workload was supplied, so request-level token usage cannot be estimated without inventing per-token coefficients.',
        dataset: datasetMetadata(dataset, { license }),
        coverage: { requests: requests.length, sessions: 0, estimated: 0, unestimated: requests.length, coverage: 0, request_level: 'unsupported' }
      };
    }
    const results = [];
    for (const event of sessions) {
      const estimate = estimateCleerSession({
        dataset, model: event.model?.resolved || event.model?.requested, workload: event.workload,
        usageScope: 'session', aliases, explicitProxy, license
      });
      results.push({ event_id: event.event_id, ...estimate });
    }
    const ok = results.filter(result => result.status === 'estimated');
    const mean = ok.length ? ok.reduce((sum, result) => sum + (result.energy_wh.mean || 0), 0) : null;
    const variance = ok.reduce((sum, result) => sum + ((result.energy_wh.standard_deviation || 0) ** 2), 0);
    const carbonResults = ok.filter(result => result.carbon_gco2e?.mean != null);
    const carbonMean = carbonResults.length === ok.length && ok.length ? ok.reduce((sum, result) => sum + result.carbon_gco2e.mean, 0) : null;
    const carbonVariance = carbonResults.reduce((sum, result) => sum + ((result.carbon_gco2e.standard_deviation || 0) ** 2), 0);
    return {
      status: ok.length === sessions.length ? 'estimated' : ok.length ? 'partial' : 'unsupported',
      method: CLEER_SESSION_METHOD,
      estimator_version: CLEER_ESTIMATOR_VERSION,
      energy_wh: { mean: r2(mean), standard_deviation: ok.length ? r2(Math.sqrt(variance)) : null, lower: null, upper: null, basis: 'estimated' },
      carbon_gco2e: carbonMean == null ? null : { mean: r2(carbonMean), standard_deviation: carbonResults.length ? r2(Math.sqrt(carbonVariance)) : null, lower: null, upper: null, basis: 'estimated' },
      boundary: results[0]?.boundary || null,
      dataset: results[0]?.dataset || datasetMetadata(dataset, { license }),
      sessions: results,
      coverage: {
        requests: requests.length,
        sessions: sessions.length,
        estimated: ok.length,
        unestimated: list.length - ok.length,
        coverage: list.length ? ok.length / list.length : null,
        request_level: 'unsupported'
      },
      assumptions: [
        'Only session-scoped records with an explicit CLEER workload are estimated.',
        'Request-level records are reported as unestimated rather than converted using invented token intensities.',
        'CLEER figures include facility energy for one session under the dataset scenario; no PUE is added.'
      ]
    };
  }
  return {
    status: 'unsupported',
    method: 'unknown',
    reason: 'Unrecognized factor dataset. Import a validated CLEER session dataset or a token-intensity dataset.',
    coverage: { requests: 0, sessions: 0, estimated: 0, unestimated: 0, coverage: null }
  };
}

export { MODEL_MATCH_STATES, stableModelName };
