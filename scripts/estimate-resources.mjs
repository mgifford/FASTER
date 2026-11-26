#!/usr/bin/env node
/**
 * Estimate imported AI usage against a local factor dataset. No model or network
 * call. CLEER request-level records remain unsupported by design; token-intensity
 * datasets produce a labelled partial/estimated value with coverage.
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {estimateAIEnergy} from '../src/cleer-estimator.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/estimate-resources.mjs --review <review.json> --usage <resource-evidence.json> --dataset <factors.json> [--license <license>] [--output <estimate.json>] [--json]

Reads normalized events from --usage (or review.resource.events) and estimates energy with a
validated CLEER session dataset or token-intensity dataset. No network or model call. CLEER cannot
estimate request-level usage; the result will be unsupported in that case.`);
  process.exit(0);
}
if (!value('--review') || !value('--usage') || !value('--dataset')) {
  console.error('--review, --usage and --dataset are required. Use --help for details.');
  process.exit(2);
}
const review = JSON.parse(readFileSync(resolve(value('--review')), 'utf8'));
const usage = JSON.parse(readFileSync(resolve(value('--usage')), 'utf8'));
const datasetText = readFileSync(resolve(value('--dataset')), 'utf8');
const dataset = JSON.parse(datasetText);
const events = (Array.isArray(usage) ? usage : usage.events || review.resource?.events || [])
  .filter(event => event?.event_type === 'ai-usage');
if (!events.length) {
  console.error('No ai-usage events were found in the usage file or review resource section.');
  process.exit(2);
}
if (usage.review?.review_execution_id && review.reviewExecutionId && usage.review.review_execution_id !== review.reviewExecutionId) {
  console.error('The usage file belongs to a different review execution.');
  process.exit(2);
}
if (events.some(event => event.review_execution_id && review.reviewExecutionId && event.review_execution_id !== review.reviewExecutionId)) {
  console.error('One or more usage events belong to a different review execution.');
  process.exit(2);
}
const estimate = estimateAIEnergy({
  dataset,
  events,
  license: value('--license') || dataset.license || dataset.methodology?.license || null
});
const output = {
  schema_version: '1.0.0',
  generated_at: new Date().toISOString(),
  review: {
    review_id: review.reviewId || null,
    review_execution_id: review.reviewExecutionId || null,
    repository: review.repository?.url || null,
    commit_sha: review.commitSha || null
  },
  usage_events: events.length,
  estimate,
  quality: {
    completeness: estimate.status === 'estimated' ? 'estimated' : estimate.status,
    notes: [
      'This is an estimate from an imported factor dataset, not a direct measurement.',
      'A partial or unsupported status is not zero consumption.',
      'Do not add CLEER and another provider estimate for the same workload.'
    ]
  }
};
const text = JSON.stringify(output, null, 2);
if (value('--output')) {
  const outputPath = resolve(value('--output'));
  writeFileSync(outputPath, text + '\n');
  console.error(`Wrote ${outputPath} (${estimate.status}, method ${estimate.method}).`);
}
if (args.includes('--json') || !value('--output')) console.log(text);
