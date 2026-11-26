#!/usr/bin/env node
/**
 * Import provider-neutral AI usage records into a FASTER review execution.
 *
 * No network or model call. Raw prompts and responses are never read into the
 * output. The review binding must match; mismatched records are rejected.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  aggregateAIUsage, dedupeResourceEvents, normalizeAIUsage, publicResourceEvent, reconcileAIUsage
} from '../src/resource-evidence.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/import-ai-usage.mjs --review <review.json> --input <usage.json> [--output <resource.json>] [--json]

Reads a review execution and one or more provider/client usage records. Records may be a JSON
array or {"records": [...]}. Output is metadata-only normalized resource evidence; no model call is
made. The review must contain reviewExecutionId (a legacy review can be re-analyzed).`);
  process.exit(0);
}

const reviewPath = resolve(value('--review') || '');
const inputPath = resolve(value('--input') || '');
if (!value('--review') || !value('--input')) {
  console.error('Both --review and --input are required. Use --help for details.');
  process.exit(2);
}
const review = JSON.parse(readFileSync(reviewPath, 'utf8'));
if (!review.reviewExecutionId) {
  console.error('The review has no reviewExecutionId. Re-analyze it with FASTER 0.4 or later, or add an explicit execution identifier before importing.');
  process.exit(2);
}
const input = JSON.parse(readFileSync(inputPath, 'utf8'));
const records = Array.isArray(input) ? input : Array.isArray(input?.records) ? input.records : null;
if (!records) {
  console.error('Input must be a JSON array or an object with a records array.');
  process.exit(2);
}
if (records.length > 500) {
  console.error('At most 500 records may be imported at once.');
  process.exit(2);
}
try {
  const normalized = records.map(record => {
    if (record?.review_execution_id && record.review_execution_id !== review.reviewExecutionId) {
      throw new Error(`Record ${record.request_id || '(no request id)'} belongs to a different review execution.`);
    }
    return normalizeAIUsage(record, { reviewExecutionId: review.reviewExecutionId, reviewId: review.reviewId || null });
  });
  const existing = Array.isArray(review.resource?.events) ? review.resource.events : [];
  const deduped = dedupeResourceEvents([...existing, ...normalized]);
  const reconciled = reconcileAIUsage(deduped.events);
  const summary = aggregateAIUsage(reconciled);
  const output = {
    schema_version: '1.0.0',
    generated_at: new Date().toISOString(),
    review: {
      review_id: review.reviewId || null,
      review_execution_id: review.reviewExecutionId,
      repository: review.repository?.url || null,
      commit_sha: review.commitSha || null,
      preset: review.preset || null
    },
    summary,
    events: reconciled.map(publicResourceEvent),
    quality: {
      completeness: summary.quality.completeness,
      notes: [
        ...summary.quality.notes,
        'Imported records are bound to the review execution above; resource evidence cannot change review decisions.',
        'The review decision set was not read or modified by this script.'
      ]
    }
  };
  const text = JSON.stringify(output, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    writeFileSync(outputPath, text + '\n');
    console.error(`Wrote ${outputPath} (${output.events.length} event(s), ${summary.requests} request(s), ${summary.sessions} session(s)).`);
  }
  if (args.includes('--json') || !value('--output')) console.log(text);
} catch (err) {
  console.error(`AI usage import rejected: ${err.message}`);
  process.exit(1);
}
