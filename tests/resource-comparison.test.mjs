import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  blankModeRecord, buildComparison, comparisonMarkdown, modeRecordFromBenchmark, REVIEW_MODES, validateModeRecord
} from '../src/resource-comparison.js';

const benchmark = JSON.parse(readFileSync(new URL('../evaluations/resources/browser-benchmark.json', import.meta.url), 'utf8'));
const baseline = JSON.parse(readFileSync(new URL('../evaluations/resources/baseline.json', import.meta.url), 'utf8'));
const deterministic = modeRecordFromBenchmark(benchmark);

test('A benchmark becomes a deterministic mode record without energy claims', () => {
  assert.equal(validateModeRecord(deterministic), deterministic);
  assert.equal(deterministic.mode, 'deterministic-faster');
  assert.equal(deterministic.resources.github_requests, 9);
  assert.equal(deterministic.resources.ai_requests, 0);
  assert.equal(deterministic.resources.remote_inference_energy_wh, null);
  assert.equal(deterministic.resources.local_energy_wh, null);
  assert.equal(deterministic.functional_units.energy_per_human_verified_decision_wh, null);
  assert.equal(deterministic.quality.precision, null);
  assert.equal(deterministic.quality.label_status, 'unavailable');
  assert.equal(deterministic.outcomes.questions, 20);
});

test('Missing modes are unavailable, not zero', () => {
  const comparison = buildComparison({records:[deterministic], baseline});
  assert.equal(comparison.modes.length, 5);
  assert.deepEqual(comparison.modes.map(mode => mode.id), REVIEW_MODES.map(mode => mode.id));
  assert.equal(comparison.modes.find(mode => mode.id === 'manual').state, 'unavailable');
  assert.equal(comparison.metrics.github_api_requests.values['deterministic-faster'], 9);
  assert.equal(comparison.metrics.github_api_requests.values.manual, null);
  assert.equal(comparison.metrics.github_api_requests.states.manual, 'unavailable');
  assert.equal(comparison.metrics.local_energy_wh.values['deterministic-faster'], null);
  assert.equal(comparison.metrics.remote_inference_energy_wh.values['deterministic-faster'], null);
  assert.equal(comparison.metrics.energy_per_verified_decision_wh.values['deterministic-faster'], null);
  assert.equal(comparison.metrics.measurement_coverage.values['deterministic-faster'], 'deterministic-workflow-only');
  assert.equal(comparison.metrics.ai_requests.values['deterministic-faster'], 0);
  assert.deepEqual(comparison.targets, ['https://github.com/faster-benchmark/fixture@1111111111111111111111111111111111111111']);
  assert.equal(comparison.target_consistent, true);
  assert.equal(comparison.reference.commit_sha, baseline.target.commit_sha);
});

test('Comparison Markdown preserves unavailable states and limitations', () => {
  const markdown = comparisonMarkdown(buildComparison({records:[deterministic], baseline}));
  assert.match(markdown, /unavailable/);
  assert.match(markdown, /not zero/);
  assert.match(markdown, /Deterministic FASTER/);
  assert.match(markdown, /Energy per verified decision \| unavailable \| unavailable/);
  assert.match(markdown, /different target/);
  assert.doesNotMatch(markdown, /0\.000 Wh/);
});

test('Mixed targets are explicitly flagged as non-comparable', () => {
  const other = blankModeRecord('prompt-based-ai');
  other.state = 'partial';
  other.target = {repository:'https://github.com/other/repo', commit_sha:'ffffffffffffffff'};
  other.quality.label_status = 'ai-assisted-unconfirmed';
  other.quality.precision = 0.5;
  other.quality.recall = 0.5;
  const comparison = buildComparison({records:[deterministic, other], baseline});
  assert.equal(comparison.target_consistent, false);
  assert.ok(comparison.limitations.some(limitation => /different repository revisions/.test(limitation)));
  assert.equal(comparison.metrics.evidence_precision.states['prompt-based-ai'], 'ai-assisted-unconfirmed');
});

test('Invalid and duplicate mode records are rejected', () => {
  assert.throws(() => validateModeRecord({...deterministic, mode:'unknown'}), /Unknown review mode/);
  assert.throws(() => buildComparison({records:[deterministic, deterministic]}), /Duplicate mode record/);
});
