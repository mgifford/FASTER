#!/usr/bin/env node
/** Build comparison.json and comparison.md from mode records; never fabricates cells. */
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {buildComparison, comparisonMarkdown} from '../src/resource-comparison.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/build-comparison.mjs [--modes evaluations/resources/modes] [--baseline evaluations/resources/baseline.json] [--json <comparison.json>] [--markdown <comparison.md>]

Reads one JSON record per available review mode, leaves missing modes unavailable, and writes
equivalent JSON and Markdown comparison reports.`);
  process.exit(0);
}
try {
  const modesDir = resolve(value('--modes') || 'evaluations/resources/modes');
  const baselinePath = resolve(value('--baseline') || 'evaluations/resources/baseline.json');
  const records = readdirSync(modesDir)
    .filter(file => file.endsWith('.json'))
    .sort()
    .map(file => JSON.parse(readFileSync(join(modesDir, file), 'utf8')));
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const comparison = buildComparison({records, baseline});
  const jsonPath = resolve(value('--json') || 'evaluations/resources/comparison.json');
  const markdownPath = resolve(value('--markdown') || 'evaluations/resources/comparison.md');
  writeFileSync(jsonPath, JSON.stringify(comparison, null, 2) + '\n');
  writeFileSync(markdownPath, comparisonMarkdown(comparison));
  console.error(`Wrote ${jsonPath} and ${markdownPath} (${records.length} mode record(s)).`);
  if (args.includes('--print')) console.log(JSON.stringify(comparison, null, 2));
} catch (error) {
  console.error(`Comparison build failed: ${error.message}`);
  process.exitCode = 1;
}
