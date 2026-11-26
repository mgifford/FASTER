#!/usr/bin/env node
/**
 * Import a CodeCarbon CSV into a FASTER review execution. Python is not required.
 * Raw project names and coordinates are not exported.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  aggregateCodeCarbon, assertNonOverlappingMeasurements, normalizeCodeCarbonRows, publicResourceEvent
} from '../src/resource-evidence.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/import-codecarbon.mjs --review <review.json> --input <emissions.csv> [--output <resource.json>] [--json]

Reads a CodeCarbon 3.x CSV (energy in kWh, emissions in kgCO2e) and converts to Wh and gCO2e.
Overlapping measurement boundaries are rejected. No Python dependency and no network call.`);
  process.exit(0);
}
if (!value('--review') || !value('--input')) {
  console.error('Both --review and --input are required. Use --help for details.');
  process.exit(2);
}
const review = JSON.parse(readFileSync(resolve(value('--review')), 'utf8'));
if (!review.reviewExecutionId) {
  console.error('The review has no reviewExecutionId. Re-analyze it with FASTER 0.4 or later before importing measurements.');
  process.exit(2);
}
try {
  const text = readFileSync(resolve(value('--input')), 'utf8');
  const imported = normalizeCodeCarbonRows(text, { reviewExecutionId: review.reviewExecutionId, reviewId: review.reviewId || null });
  if (!imported.events.length) throw new Error(imported.warnings[0] || 'No usable CodeCarbon rows were found.');
  const existing = Array.isArray(review.resource?.events)
    ? review.resource.events.filter(event => event.event_type === 'codecarbon-measurement') : [];
  const overlap = assertNonOverlappingMeasurements([...existing, ...imported.events]);
  if (!overlap.ok) throw new Error(overlap.reason);
  const all = [...existing, ...imported.events];
  const aggregate = aggregateCodeCarbon(all);
  const output = {
    schema_version: '1.0.0',
    generated_at: new Date().toISOString(),
    review: {
      review_id: review.reviewId || null,
      review_execution_id: review.reviewExecutionId,
      repository: review.repository?.url || null,
      commit_sha: review.commitSha || null
    },
    summary: aggregate,
    events: all.map(publicResourceEvent),
    warnings: imported.warnings,
    quality: {
      completeness: aggregate.ok ? aggregate.quality.completeness : 'partial',
      notes: [
        'CodeCarbon values are hardware-model estimates, not direct whole-system electricity measurements.',
        'GPU energy is null when CodeCarbon did not detect a GPU; it is not reported as zero.',
        'Do not add measurements with different or overlapping boundaries.'
      ]
    }
  };
  const textOut = JSON.stringify(output, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    writeFileSync(outputPath, textOut + '\n');
    console.error(`Wrote ${outputPath} (${all.length} measurement(s)).`);
  }
  if (args.includes('--json') || !value('--output')) console.log(textOut);
} catch (err) {
  console.error(`CodeCarbon import rejected: ${err.message}`);
  process.exit(1);
}
