#!/usr/bin/env node
/** Convert a controlled browser benchmark report into a comparison mode record. */
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {modeRecordFromBenchmark, validateModeRecord} from '../src/resource-comparison.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/mode-from-benchmark.mjs [--input evaluations/resources/browser-benchmark.json] [--output evaluations/resources/modes/deterministic-fixture.json] [--json]

Writes a deterministic-mode record from the browser benchmark. Quality labels and energy remain
null; wall-clock workflow observations are not converted into energy.`);
  process.exit(0);
}
try {
  const inputPath = resolve(value('--input') || 'evaluations/resources/browser-benchmark.json');
  const benchmark = JSON.parse(readFileSync(inputPath, 'utf8'));
  const record = modeRecordFromBenchmark(benchmark);
  validateModeRecord(record);
  const text = JSON.stringify(record, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    writeFileSync(outputPath, text + '\n');
    console.error(`Wrote ${outputPath}`);
  }
  if (args.includes('--json') || !value('--output')) console.log(text);
} catch (error) {
  console.error(`Mode conversion failed: ${error.message}`);
  process.exitCode = 1;
}
