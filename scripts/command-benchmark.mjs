#!/usr/bin/env node
/**
 * Batch deterministic command benchmark. Wall-clock only; no energy claim.
 * Wrap with CodeCarbon for an optional local energy estimate:
 *
 *   codecarbon monitor --no-api -- node scripts/command-benchmark.mjs --workload evaluate --runs 20
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/command-benchmark.mjs [--workload evaluate|check|overhead] [--runs 20] [--warmup 2] [--output <file>] [--json]

Runs a predefined FASTER command repeatedly and reports wall-clock time. No model,
network call or CodeCarbon dependency is used. Wrap the whole command with CodeCarbon
to estimate local energy; the result is not remote inference energy.`);
  process.exit(0);
}
const workloads = {
  evaluate: ['run', 'evaluate'],
  check: ['run', 'check'],
  overhead: ['run', 'resource:overhead']
};
const workload = value('--workload') || 'evaluate';
if (!workloads[workload]) {
  console.error(`Unknown workload "${workload}". Choose evaluate, check or overhead.`);
  process.exit(2);
}
const runs = Math.max(1, Math.min(200, Number(value('--runs')) || 20));
const warmup = Math.max(0, Math.min(20, Number(value('--warmup')) || 2));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const commandArgs = workloads[workload];

function runOnce() {
  const started = performance.now();
  const result = spawnSync(npm, commandArgs, { cwd: process.cwd(), stdio: 'ignore', env: process.env });
  const elapsed = performance.now() - started;
  if (result.status !== 0) throw new Error(`npm ${commandArgs.join(' ')} failed with status ${result.status}`);
  return elapsed;
}
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const round = value => Math.round(value * 1000) / 1000;
try {
  for (let index = 0; index < warmup; index++) runOnce();
  const times = [];
  for (let index = 0; index < runs; index++) times.push(runOnce());
  const report = {
    schema_version: '1.0.0',
    generated_at: new Date().toISOString(),
    workload,
    command: `npm ${commandArgs.join(' ')}`,
    runs,
    warmup_runs: warmup,
    wall_clock_ms: {
      median: round(median(times)),
      min: round(Math.min(...times)),
      max: round(Math.max(...times)),
      total: round(times.reduce((sum, time) => sum + time, 0))
    },
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    measurement: {
      basis: 'process wall-clock time from Node',
      not_measured: ['CPU time', 'energy', 'remote inference', 'CI runner billable time'],
      note: 'Short runs are sensitive to startup and scheduling. CodeCarbon wrapping is optional; do not present this as an energy measurement.'
    }
  };
  const text = JSON.stringify(report, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    writeFileSync(outputPath, text + '\n');
    console.error(`Wrote ${outputPath}`);
  }
  if (args.includes('--json')) console.log(text);
  else {
    console.log(`# Command benchmark: ${report.command}\n`);
    console.log(`- Runs: ${runs} (+${warmup} warm-up)`);
    console.log(`- Median: ${report.wall_clock_ms.median} ms`);
    console.log(`- Range: ${report.wall_clock_ms.min}–${report.wall_clock_ms.max} ms`);
    console.log(`- Total: ${report.wall_clock_ms.total} ms`);
    console.log(`\n${report.measurement.note}`);
    console.log(`Optional local energy wrapper: codecarbon monitor --no-api -- node scripts/command-benchmark.mjs --workload ${workload} --runs ${runs}`);
  }
} catch (error) {
  console.error(`Command benchmark failed: ${error.message}`);
  process.exitCode = 1;
}
