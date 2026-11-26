#!/usr/bin/env node
/**
 * Validate a locally supplied CLEER models.json without redistributing it.
 * Prints metadata, checksum, license and optional model matches.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { matchModel, validateCleerDataset, datasetMetadata } from '../src/cleer-estimator.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/import-cleer-factors.mjs --input <models.json> [--meta <meta.json>] [--match <model>] [--json]

Validates the shape of a CLEER dashboard dataset and prints its metadata, checksum and license.
The dataset stays local; it is not copied into FASTER. CLEER publishes per-session figures, not
per-token intensities. Use --match to test exact/alias/proxy model matching.`);
  process.exit(0);
}
if (!value('--input')) {
  console.error('--input <models.json> is required. Use --help for details.');
  process.exit(2);
}
try {
  const rawText = readFileSync(resolve(value('--input')), 'utf8');
  const dataset = JSON.parse(rawText);
  let meta = null;
  if (value('--meta')) meta = JSON.parse(readFileSync(resolve(value('--meta')), 'utf8'));
  const license = meta?.license ? `${meta.license.data || ''} / ${meta.license.code || ''} / ${meta.license.methodology || ''}`.trim() : null;
  const expected = meta?.sha256 || value('--sha256') || null;
  const validation = validateCleerDataset(dataset, { rawText, expectedChecksum: expected, license });
  const result = {
    ok: validation.ok,
    errors: validation.errors,
    checksum: validation.checksum,
    expected_checksum: expected,
    metadata: validation.metadata || datasetMetadata(dataset, { checksum: validation.checksum, license }),
    match: value('--match') ? matchModel(dataset, value('--match'), { aliases: {} }) : null,
    warning: 'CLEER data is CC BY-NC 4.0. It stays local and is not redistributed by FASTER. CLEER publishes per-session figures only; request-level token energy cannot be derived from it.'
  };
  const text = JSON.stringify(result, null, 2);
  if (args.includes('--json')) console.log(text);
  else {
    console.log(`CLEER dataset: ${validation.ok ? 'valid' : 'INVALID'}`);
    if (result.metadata) {
      console.log(`- Schema: ${result.metadata.schema_version}`);
      console.log(`- Data updated: ${result.metadata.data_updated}`);
      console.log(`- Methodology: ${result.metadata.methodology?.engine || 'unknown'}`);
      console.log(`- Models: ${result.metadata.model_count}`);
      console.log(`- Checksum: ${result.metadata.checksum}`);
      console.log(`- License: ${result.metadata.license || 'not supplied'}`);
    }
    if (result.match) console.log(`- Match ${value('--match')}: ${result.match.state}${result.match.matched ? ` -> ${result.match.matched}` : ''}`);
    if (!validation.ok) console.log(validation.errors.map(error => `  - ${error}`).join('\n'));
    console.log(`- ${result.warning}`);
  }
  if (!validation.ok) process.exitCode = 1;
} catch (err) {
  console.error(`CLEER validation failed: ${err.message}`);
  process.exit(1);
}
