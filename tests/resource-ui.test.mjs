import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const appMeta = JSON.parse(readFileSync(new URL('../data/app-meta.json', import.meta.url), 'utf8'));

test('The accessible resource panel exposes metadata-only controls', () => {
  assert.match(html, /id="resource-panel"/);
  assert.match(html, /id="resource-heading"/);
  assert.match(html, /id="resource-summary"/);
  assert.match(html, /id="resource-limitations"/);
  assert.match(html, /id="download-resource"/);
  assert.match(html, /id="import-ai-usage"/);
  assert.match(html, /id="import-codecarbon"/);
  assert.match(html, /id="import-factors"/);
  assert.match(html, /id="review-timer-start"/);
  assert.match(html, /id="review-timer-finish"/);
  assert.match(html, /id="review-timer-status"/);
  assert.match(html, /Metadata-only counters and imported measurements/);
  assert.match(html, /cannot change a review answer/);
});

test('Resource values use a definition list with reflow rules', () => {
  assert.match(css, /\.resource-grid\{[^}]*grid-template-columns/);
  assert.match(css, /\.resource-grid dd\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /@media\(max-width:680px\)\{\.resource-grid\{grid-template-columns:1fr\}/);
});

test('Application metadata is versioned consistently', () => {
  assert.equal(appMeta.version, packageJson.version);
  assert.match(appMeta.revision, /^[A-Za-z0-9._-]+$/);
  assert.equal(appMeta.source, 'https://github.com/mgifford/FASTER');
});
