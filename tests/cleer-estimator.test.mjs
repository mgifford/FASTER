import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  detectFactorDataset, estimateAIEnergy, estimateCleerSession, estimateTokenIntensity,
  matchModel, validateCleerDataset, validateTokenIntensityDataset
} from '../src/cleer-estimator.js';
import {normalizeAIUsage} from '../src/resource-evidence.js';

const cleer = JSON.parse(readFileSync(new URL('../data/resource/examples/synthetic-cleer-models.json', import.meta.url), 'utf8'));
const tokenDataset = JSON.parse(readFileSync(new URL('../data/resource/examples/synthetic-token-intensity.json', import.meta.url), 'utf8'));

function usage(record = {}) {
  return normalizeAIUsage({
    provider:'example', model:{resolved:'synthetic-model-a'}, request_id:'r-1',
    occurred_at:'2026-11-25T00:00:00Z',
    usage:{input_total:1000, uncached_input:1000, cache_read:100, cache_creation:0, output:100, reasoning:0},
    ...record
  }, {reviewExecutionId:'rex-estimate', reviewId:'rv-estimate'});
}

test('Synthetic CLEER-shaped datasets validate with component sums', () => {
  const result = validateCleerDataset(cleer);
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.metadata.model_count, 2);
  assert.equal(detectFactorDataset(cleer), 'cleer-session');
  const broken = JSON.parse(JSON.stringify(cleer));
  broken.models[0].results['chat.light'].energy_wh.mean = 2.0;
  assert.equal(validateCleerDataset(broken).ok, false);
});

test('CLEER checksums are reported and mismatches are rejected', () => {
  const rawText = JSON.stringify(cleer);
  const ok = validateCleerDataset(cleer, {rawText});
  assert.match(ok.checksum, /^[0-9a-f]{64}$/);
  const bad = validateCleerDataset(cleer, {rawText, expectedChecksum:'0'.repeat(64)});
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join(' '), /checksum/);
});

test('Model matching is explicit and never silently substitutes', () => {
  assert.equal(matchModel(cleer, 'synthetic-model-a').state, 'exact');
  assert.equal(matchModel(cleer, 'Synthetic Model A').matched, 'Synthetic Model A');
  assert.equal(matchModel(cleer, 'synth-a', {aliases:{'synth-a':'Synthetic Model A'}}).state, 'documented_alias');
  assert.equal(matchModel(cleer, 'synth-a', {explicitProxy:{'synth-a':'Synthetic Model A'}}).state, 'explicit_proxy');
  assert.equal(matchModel(cleer, 'unknown-model').state, 'unsupported');
  assert.equal(matchModel(cleer, '').state, 'unknown');
  const duplicate = {models:[{name:'A-B'},{name:'A B'}]};
  assert.equal(matchModel(duplicate, 'a b').state, 'ambiguous');
});

test('CLEER session estimates preserve mean, standard deviation and boundary', () => {
  const estimate = estimateCleerSession({dataset:cleer, model:'Synthetic Model A', workload:'chat.light', usageScope:'session'});
  assert.equal(estimate.status, 'estimated');
  assert.equal(estimate.energy_wh.mean, 1.0);
  assert.equal(estimate.energy_wh.standard_deviation, 0.1);
  assert.equal(estimate.energy_wh.lower, null);
  assert.equal(estimate.energy_wh.upper, null);
  assert.equal(estimate.boundary, 'cleer-dashboard-session-facility');
  assert.equal(estimate.tokens.basis, 'unavailable');
  assert.equal(estimate.dataset.scenario.grid_gco2e_per_kwh, 500);
  assert.equal(estimate.carbon_gco2e.mean, 0.5);
});

test('Request-level usage cannot be turned into a CLEER estimate', () => {
  const estimate = estimateCleerSession({dataset:cleer, model:'Synthetic Model A', workload:'chat.light', usageScope:'request'});
  assert.equal(estimate.status, 'unsupported');
  assert.match(estimate.reason, /per-session/);
  assert.equal(estimate.energy_wh, undefined);
});

test('Unknown workload and unsupported model are reported, not guessed', () => {
  const badWorkload = estimateCleerSession({dataset:cleer, model:'Synthetic Model A', workload:'chat.unknown', usageScope:'session'});
  assert.equal(badWorkload.status, 'unsupported');
  assert.deepEqual(badWorkload.available_workloads, ['agentic.typical','chat.light']);
  const badModel = estimateCleerSession({dataset:cleer, model:'unknown', workload:'chat.light', usageScope:'session'});
  assert.equal(badModel.status, 'unsupported');
  assert.equal(badModel.match.state, 'unsupported');
});

test('Token-intensity estimates use explicit coefficients and preserve uncertainty', () => {
  const estimate = estimateTokenIntensity({dataset:tokenDataset, events:[usage()]});
  assert.equal(estimate.status, 'estimated');
  assert.equal(estimate.method, 'token-intensity-v1');
  assert.ok(Math.abs(estimate.energy_wh.mean - 0.00071) < 1e-12);
  assert.ok(estimate.energy_wh.standard_deviation > 0);
  assert.equal(estimate.energy_wh.lower, null);
  assert.equal(estimate.energy_wh.upper, null);
  assert.equal(estimate.coverage.estimated, 1);
  assert.equal(estimate.dataset.methodology.license, 'AGPL-3.0-only');
});

test('Missing cache-creation factors produce a labelled partial estimate', () => {
  const event = usage();
  event.tokens.cache_creation = 100;
  const estimate = estimateTokenIntensity({dataset:tokenDataset, events:[event]});
  assert.equal(estimate.status, 'partial');
  assert.equal(estimate.by_model[0].partial, true);
  assert.match(estimate.assumptions.join(' '), /not reclassified as cache reads/);
});

test('Unsupported and incomplete requests reduce coverage without using zero', () => {
  const unsupported = usage({model:{resolved:'unknown-model'}, request_id:'r-2'});
  const noTokens = usage({request_id:'r-3'});
  noTokens.tokens = {input_total:null, uncached_input:null, cache_creation:null, cache_read:null, output:null, reasoning:null, reasoning_included_in_output:null, basis:'unavailable'};
  const estimate = estimateTokenIntensity({dataset:tokenDataset, events:[usage(), unsupported, noTokens]});
  assert.equal(estimate.status, 'partial');
  assert.equal(estimate.coverage.requests, 3);
  assert.equal(estimate.coverage.estimated, 1);
  assert.equal(estimate.coverage.unestimated, 2);
  assert.equal(estimate.coverage.unsupported_models[0], 'unknown-model');
});

test('CLEER request events are reported unsupported while session events estimate', () => {
  const request = usage({request_id:'r-c', usage_scope:'request'});
  const requestEstimate = estimateAIEnergy({dataset:cleer, events:[request]});
  assert.equal(requestEstimate.status, 'unsupported');
  assert.equal(requestEstimate.coverage.request_level, 'unsupported');
  const session = usage({request_id:'r-s', usage_scope:'session', workload:'chat.light'});
  const sessionEstimate = estimateAIEnergy({dataset:cleer, events:[session]});
  assert.equal(sessionEstimate.status, 'estimated');
  assert.equal(sessionEstimate.energy_wh.mean, 1.0);
  assert.equal(sessionEstimate.carbon_gco2e.mean, 0.5);
  assert.equal(sessionEstimate.boundary, 'cleer-dashboard-session-facility');
});

test('Token-intensity dataset validation rejects missing units and models', () => {
  assert.equal(validateTokenIntensityDataset(tokenDataset).ok, true);
  const broken = JSON.parse(JSON.stringify(tokenDataset));
  delete broken.methodology.boundary;
  broken.models[0].factors.output_wh_per_token = -1;
  const result = validateTokenIntensityDataset(broken);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /boundary|output_wh_per_token/);
});
