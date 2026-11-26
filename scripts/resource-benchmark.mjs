#!/usr/bin/env node
/**
 * Measure the wall-clock overhead of resource telemetry in the deterministic
 * evidence engine. No network, no model, no CodeCarbon. This is a development
 * benchmark, not an energy or CPU-time measurement.
 */
import {findEvidence} from '../src/review-core.js';
import {createTelemetry} from '../src/resource-telemetry.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/resource-benchmark.mjs [--runs 20] [--json]

Runs the deterministic evidence engine over a synthetic corpus with and without
telemetry. Reports wall-clock milliseconds and telemetry event size. Not CPU time,
not energy, not a comparative review result.`);
  process.exit(0);
}
const runs = Math.max(2, Math.min(200, Number(value('--runs')) || 20));
const questions = Array.from({length:5}, (_, index) => ({
  id:`Q-${index}`, area:'accessibility', prompt:`Question ${index}?`, why:'Synthetic benchmark question.'
}));
const rules = questions.map((question, index) => ({
  id:`R-${index}`, questionId:question.id, phrases:['keyboard', 'accessible name', 'contrast']
}));
const docs = Array.from({length:20}, (_, docIndex) => ({
  path:`docs/file-${docIndex}.md`,
  kind:'repository-document',
  content:Array.from({length:150}, (_, line) => {
    const topics = ['Keyboard navigation and focus order are described.', 'The accessible name guidance covers controls.', 'Contrast and reduced motion are mentioned.', 'Unrelated project maintenance notes.'];
    return `${line + 1}: ${topics[(docIndex + line) % topics.length]}`;
  }).join('\n')
}));
const bytes = docs.reduce((sum, doc) => sum + Buffer.byteLength(doc.content), 0);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function measure(telemetryFactory) {
  const times = [];
  let events = 0;
  let eventBytes = 0;
  for (let run = 0; run < runs; run++) {
    const telemetry = telemetryFactory ? telemetryFactory() : null;
    const started = performance.now();
    findEvidence({files:docs, issues:[], rules, questions, repoUrl:'https://github.com/o/r', sha:'benchmark', telemetry});
    times.push(performance.now() - started);
    if (telemetry) {
      const snapshot = telemetry.snapshot();
      events += snapshot.events.length;
      eventBytes += snapshot.monitoring.events_bytes;
    }
  }
  return { median_ms: median(times), min_ms: Math.min(...times), max_ms: Math.max(...times), events, event_bytes: eventBytes };
}

// Warm-up.
findEvidence({files:docs, issues:[], rules, questions, repoUrl:'https://github.com/o/r', sha:'benchmark'});
const without = measure(null);
const withTelemetry = measure(() => createTelemetry({reviewExecutionId:'rex-benchmark', maxEvents:400}));
const result = {
  schema_version: '1.0.0',
  generated_at: new Date().toISOString(),
  runs,
  corpus: {documents:docs.length, bytes, questions:questions.length, rules:rules.length},
  without_telemetry: without,
  with_telemetry: withTelemetry,
  overhead_median_ms: Math.round((withTelemetry.median_ms - without.median_ms) * 1000) / 1000,
  overhead_percent: without.median_ms ? Math.round(((withTelemetry.median_ms - without.median_ms) / without.median_ms) * 10000) / 100 : null,
  telemetry_events_per_run: withTelemetry.events / runs,
  telemetry_bytes_per_run: Math.round(withTelemetry.event_bytes / runs),
  note: 'Wall-clock observations on one machine. Not CPU time, not energy, and not a comparison of review modes.'
};
if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`# Telemetry overhead benchmark\n`);
  console.log(`- Runs: ${runs}`);
  console.log(`- Corpus: ${docs.length} documents, ${bytes} bytes, ${questions.length} questions, ${rules.length} rules`);
  console.log(`- Without telemetry: ${without.median_ms.toFixed(3)} ms median (${without.min_ms.toFixed(3)}–${without.max_ms.toFixed(3)})`);
  console.log(`- With telemetry: ${withTelemetry.median_ms.toFixed(3)} ms median (${withTelemetry.min_ms.toFixed(3)}–${withTelemetry.max_ms.toFixed(3)})`);
  console.log(`- Difference: ${result.overhead_median_ms.toFixed(3)} ms median, ${result.overhead_percent?.toFixed(2) ?? 'unavailable'}%`);
  console.log(`- Telemetry size: ${result.telemetry_events_per_run.toFixed(0)} events, ${result.telemetry_bytes_per_run} bytes per run`);
  console.log(`\n${result.note}`);
}
