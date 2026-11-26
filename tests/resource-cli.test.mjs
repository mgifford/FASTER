import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {newReview} from '../src/review-core.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const question = {id:'ACC-001', area:'accessibility', prompt:'Accessible?', why:'Test.'};
const review = newReview({
  repo:{url:'https://github.com/o/r'}, sha:'abc1234', selectedAreas:['accessibility'], questions:[question],
  evidence:{'ACC-001':[]}, sourceConfig:{reviewAreas:[{id:'accessibility',title:'Accessibility'}]},
  fileSummary:['README.md'], app:{version:'0.4.0',revision:'test'}
});
const temp = mkdtempSync(join(tmpdir(), 'faster-resource-cli-'));
const reviewPath = join(temp, 'review.json');
writeFileSync(reviewPath, JSON.stringify(review, null, 2));

function run(script, args) {
  const result = spawnSync(process.execPath, [join(root, 'scripts', script), ...args], {cwd:root, encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result;
}

test.after(() => rmSync(temp, {recursive:true, force:true}));

test('AI usage CLI binds records to the review execution and writes sanitized output', () => {
  const output = join(temp, 'ai.json');
  run('import-ai-usage.mjs', [
    '--review', reviewPath,
    '--input', join(root, 'data/resource/examples/synthetic-ai-usage.json'),
    '--output', output
  ]);
  const result = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(result.review.review_execution_id, review.reviewExecutionId);
  assert.equal(result.events.length, 2);
  assert.equal(result.summary.requests, 2);
  assert.equal(result.summary.tokens.uncached_input, 20000);
  assert.equal(result.summary.tokens.cache_creation, null);
  const json = JSON.stringify(result);
  assert.doesNotMatch(json, /SECRET|prompt text|reviewer identity/);
});

test('CodeCarbon CLI converts units and reports boundaries', () => {
  const output = join(temp, 'codecarbon.json');
  run('import-codecarbon.mjs', [
    '--review', reviewPath,
    '--input', join(root, 'data/resource/examples/synthetic-codecarbon-emissions.csv'),
    '--output', output
  ]);
  const result = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(result.events.length, 2);
  assert.equal(result.summary.energy_wh, 0.125);
  assert.equal(result.summary.carbon_gco2e, 1.05);
  assert.equal(result.summary.boundary, 'process-and-descendants');
  assert.equal(result.summary.gpu_measured, false);
  assert.doesNotMatch(JSON.stringify(result), /FASTER synthetic|longitude|latitude/);
});

test('CLEER CLI validates a shaped dataset and does not redistribute it', () => {
  const result = run('import-cleer-factors.mjs', [
    '--input', join(root, 'data/resource/examples/synthetic-cleer-models.json'),
    '--match', 'Synthetic Model A',
    '--json'
  ]);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.metadata.model_count, 2);
  assert.equal(payload.match.state, 'exact');
  assert.match(payload.warning, /CC BY-NC 4\.0/);
});
