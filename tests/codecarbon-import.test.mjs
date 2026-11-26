import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  aggregateCodeCarbon, assertNonOverlappingMeasurements, normalizeCodeCarbonRows, parseCsv, publicResourceEvent
} from '../src/resource-evidence.js';

const fixture = readFileSync(new URL('../data/resource/examples/synthetic-codecarbon-emissions.csv', import.meta.url), 'utf8');
const header = 'timestamp,project_name,run_id,duration,emissions,energy_consumed,cpu_energy,gpu_energy,ram_energy,gpu_count,gpu_model,tracking_mode,codecarbon_version,os,cpu_model';
const row = values => `${header}\n${values}\n`;

test('CSV parsing handles quoted commas and trailing empty fields', () => {
  const parsed = parseCsv('a,b,c\n"x, y",2,\n');
  assert.deepEqual(parsed.headers, ['a','b','c']);
  assert.deepEqual(parsed.rows[0], {a:'x, y', b:'2', c:''});
});

test('CodeCarbon 3.x CSV converts kWh to Wh and kgCO2e to gCO2e', () => {
  const result = normalizeCodeCarbonRows(fixture, {reviewExecutionId:'rex-cc'});
  assert.equal(result.events.length, 2);
  const first = result.events[0];
  assert.equal(first.event_type, 'codecarbon-measurement');
  assert.equal(first.measurements.energy.total_wh, 0.05);
  assert.equal(first.measurements.energy.cpu_wh, 0.04);
  assert.equal(first.measurements.energy.ram_wh, 0.01);
  assert.equal(first.measurements.carbon.total_gco2e, 0.42000000000000004);
  assert.equal(first.measurements.energy.boundary, 'process-and-descendants');
  assert.equal(first.measurements.environment.tracking_mode, 'process');
  assert.equal(first.measurements.environment.codecarbon_version, '3.3.3');
  assert.equal(first.measurements.energy.source_units.energy_consumed, 'kWh');
  assert.equal(first.measurements.carbon.source_units.emissions, 'kgCO2e');
  assert.equal(first.measurements.energy.cpu_power_w, 12);
  assert.equal(first.measurements.energy.ram_power_w, 3);
  assert.equal(first.measurements.environment.sampling_interval_s, null);
  assert.equal(first.duration_ms, 12500);
});

test('Undetected GPU energy is null, not measured zero', () => {
  const result = normalizeCodeCarbonRows(fixture, {reviewExecutionId:'rex-cc'});
  for (const event of result.events) {
    assert.equal(event.measurements.energy.gpu_wh, null);
    assert.equal(event.measurements.energy.gpu_measured, false);
    assert.ok(event.quality.missing.includes('energy.gpu'));
    assert.equal(event.quality.completeness, 'partial');
  }
  assert.ok(result.warnings.some(warning => /not reported as a measured zero/.test(warning)));
});

test('A detected GPU is preserved with its own energy', () => {
  const csv = row('2026-11-25T00:00:00,test,run-gpu,10,0.0001,0.0001,0.00004,0.00002,0.00001,1,Test GPU,process,3.3.3,macOS,Test CPU');
  const result = normalizeCodeCarbonRows(csv, {reviewExecutionId:'rex-cc'});
  assert.equal(result.events[0].measurements.energy.gpu_wh, 0.02);
  assert.equal(result.events[0].measurements.energy.gpu_measured, true);
  assert.equal(result.events[0].quality.completeness, 'complete');
});

test('Overlapping measurements are refused instead of added', () => {
  const csv = row('2026-11-25T00:00:00,test,run-1,10,0.0001,0.0001,0.00004,,0.00001,0,,process,3.3.3,macOS,Test CPU')
    + '2026-11-25T00:00:05,test,run-2,10,0.0001,0.0001,0.00004,,0.00001,0,,process,3.3.3,macOS,Test CPU\n';
  const result = normalizeCodeCarbonRows(csv, {reviewExecutionId:'rex-cc'});
  const overlap = assertNonOverlappingMeasurements(result.events);
  assert.equal(overlap.ok, false);
  assert.match(overlap.reason, /overlap/);
  const aggregate = aggregateCodeCarbon(result.events);
  assert.equal(aggregate.ok, false);
  assert.equal(aggregate.energy_wh, null);
});

test('Different measurement boundaries are refused', () => {
  const csv = row('2026-11-25T00:00:00,test,run-1,10,0.0001,0.0001,0.00004,,0.00001,0,,process,3.3.3,macOS,Test CPU')
    + '2026-11-25T00:01:00,test,run-2,10,0.0001,0.0001,0.00004,,0.00001,0,,machine,3.3.3,macOS,Test CPU\n';
  const result = normalizeCodeCarbonRows(csv, {reviewExecutionId:'rex-cc'});
  const overlap = assertNonOverlappingMeasurements(result.events);
  assert.equal(overlap.ok, false);
  assert.match(overlap.reason, /different boundaries/);
});

test('Sequential measurements with the same boundary aggregate', () => {
  const result = normalizeCodeCarbonRows(fixture, {reviewExecutionId:'rex-cc'});
  const aggregate = aggregateCodeCarbon(result.events);
  assert.equal(aggregate.ok, true);
  assert.equal(aggregate.measurements, 2);
  assert.equal(aggregate.energy_wh, 0.125);
  assert.equal(aggregate.carbon_gco2e, 1.05);
  assert.equal(aggregate.quality.completeness, 'partial');
  assert.ok(aggregate.quality.missing.includes('energy.gpu'));
});

test('Missing required columns are rejected', () => {
  assert.throws(() => normalizeCodeCarbonRows('timestamp,run_id\n2026-11-25T00:00:00,r\n', {reviewExecutionId:'rex'}), /missing required columns/);
});

test('Malformed rows are skipped with a warning', () => {
  const csv = row('2026-11-25T00:00:00,test,run-ok,10,0.0001,0.0001,0.00004,,0.00001,0,,process,3.3.3,macOS,Test CPU')
    + '2026-11-25T00:01:00,test,run-bad,10,,,0.00004,,0.00001,0,,process,3.3.3,macOS,Test CPU\n';
  const result = normalizeCodeCarbonRows(csv, {reviewExecutionId:'rex'});
  assert.equal(result.events.length, 1);
  assert.ok(result.warnings.some(warning => /run-bad/.test(warning)));
});

test('Public CodeCarbon export omits project name, coordinates and local paths', () => {
  const result = normalizeCodeCarbonRows(fixture, {reviewExecutionId:'rex-cc'});
  const exported = publicResourceEvent(result.events[0]);
  const json = JSON.stringify(exported);
  assert.doesNotMatch(json, /FASTER synthetic|project_name|longitude|latitude|-75\.7/);
  assert.equal(exported.measurements.energy.total_wh, 0.05);
});
