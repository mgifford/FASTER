import test from 'node:test';
import assert from 'node:assert/strict';
import {clearCache, discoverRepository, fetchRepositorySources} from '../src/github.js';
import {createTelemetry} from '../src/resource-telemetry.js';
import {findEvidence} from '../src/review-core.js';

const encoder = text => Buffer.from(text).toString('base64');
const json = body => new Response(JSON.stringify(body), {status:200, headers:{'content-type':'application/json','x-ratelimit-limit':'60','x-ratelimit-remaining':'50','x-ratelimit-reset':'1795176000','content-length':'120'}});
const router = [
  ['https://api.github.com/repos/o/r', () => json({private:false, default_branch:'main', description:'Library', topics:['library'], license:{spdx_id:'MIT'}, language:'JavaScript', archived:false, stargazers_count:1, forks_count:0, updated_at:'2026-11-20T00:00:00Z', homepage:null, html_url:'https://github.com/o/r'})],
  ['https://api.github.com/repos/o/r/commits/main', () => json({sha:'abcdef1234567890', commit:{tree:{sha:'tree-telemetry'}}})],
  ['https://api.github.com/repos/o/r/git/trees/tree-telemetry?recursive=1', () => json({truncated:false, tree:[
    {path:'README.md', type:'blob', size:20, sha:'blob-readme'},
    {path:'docs/security.md', type:'blob', size:30, sha:'blob-security'}
  ]})],
  ['https://api.github.com/repos/o/r/git/blobs/blob-readme', () => json({encoding:'base64', content:encoder('# README\nKeyboard and accessible name guidance.')})],
  ['https://api.github.com/repos/o/r/git/blobs/blob-security', () => json({encoding:'base64', content:encoder('# Security\nThreat model and trust boundary.')})],
  ['https://api.github.com/repos/o/r/issues?state=all&per_page=30&sort=updated&direction=desc', () => json([])],
  ['https://api.github.com/repos/o/r/pulls?state=all&per_page=10&sort=updated&direction=desc', () => json([])]
];

test('GitHub retrieval telemetry counts requests, cache use and payload size', async () => {
  clearCache();
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const route = router.find(([prefix]) => String(url) === prefix);
    if (!route) throw new Error(`Unexpected fetch ${url}`);
    return route[1]();
  };
  try {
    const telemetry = createTelemetry({reviewExecutionId:'rex-github'});
    const discovery = await discoverRepository('https://github.com/o/r', 'main', {telemetry});
    assert.equal(discovery.inventory.counts.documents, 2);
    assert.equal(telemetry.summary.github.requests, 3);
    assert.equal(telemetry.summary.github.by_type.repository, 1);
    assert.equal(telemetry.summary.github.by_type.commit, 1);
    assert.equal(telemetry.summary.github.by_type.tree, 1);
    assert.equal(telemetry.summary.github.cache_misses, 1);
    assert.equal(telemetry.summary.github.response_bytes, 360);
    assert.equal(telemetry.summary.retrieval.documents_discovered, 2);

    const sources = await fetchRepositorySources({repo:discovery.repo, sha:discovery.sha, tree:discovery.tree, paths:['README.md','docs/security.md'], telemetry});
    assert.equal(sources.files.length, 2);
    assert.equal(telemetry.summary.github.requests, 7);
    assert.equal(telemetry.summary.github.by_type.blob, 2);
    assert.equal(telemetry.summary.github.by_type.issues, 1);
    assert.equal(telemetry.summary.github.by_type.pulls, 1);
    assert.equal(telemetry.summary.github.cache_misses, 3);
    assert.equal(telemetry.summary.retrieval.documents_retrieved, 2);
    assert.equal(telemetry.summary.retrieval.issues_retrieved, 0);
    assert.equal(telemetry.summary.retrieval.pull_requests_retrieved, 0);

    await discoverRepository('https://github.com/o/r', 'main', {telemetry});
    assert.equal(telemetry.summary.github.cache_hits, 1, 'tree should be served from the immutable cache');
    await fetchRepositorySources({repo:discovery.repo, sha:discovery.sha, tree:discovery.tree, paths:['README.md'], telemetry});
    assert.equal(telemetry.summary.github.cache_hits, 2);
    assert.equal(telemetry.snapshot().events.filter(event => event.event_type === 'github-request').length, 11);
  } finally {
    globalThis.fetch = original;
    clearCache();
  }
});

test('Evidence processing telemetry records bounded counters', () => {
  const telemetry = createTelemetry({reviewExecutionId:'rex-evidence'});
  const question = {id:'ACC-001', area:'accessibility', prompt:'Accessible?', why:'Test.'};
  const evidence = findEvidence({
    files:[{path:'README.md', content:'Keyboard and accessible name guidance for users.', kind:'repository-document'}],
    issues:[], rules:[{id:'r', questionId:'ACC-001', phrases:['keyboard']}], questions:[question],
    repoUrl:'https://github.com/o/r', sha:'abc1234', telemetry
  });
  assert.equal(evidence['ACC-001'].length, 1);
  const summary = telemetry.summary.evidence;
  assert.equal(summary.runs, 1);
  assert.equal(summary.documents, 1);
  assert.equal(summary.questions, 1);
  assert.equal(summary.rules, 1);
  assert.equal(summary.candidates, 1);
  assert.equal(summary.source_categories['repository-document'], 1);
  assert.equal(typeof summary.duration_ms, 'number');
});

test('No reviewable document skips discussion requests to conserve API budget', async () => {
  clearCache();
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/git/trees/')) return json({truncated:false, tree:[{path:'src/index.js', type:'blob', size:10, sha:'blob-code'}]});
    if (String(url).includes('/git/blobs/')) return json({encoding:'base64', content:encoder('const x = 1;')});
    if (String(url).includes('/issues?')) throw new Error('issues should not be fetched');
    if (String(url).includes('/pulls?')) throw new Error('pulls should not be fetched');
    return router.find(([prefix]) => String(url) === prefix)?.[1]() || json({});
  };
  try {
    const telemetry = createTelemetry({reviewExecutionId:'rex-skip'});
    const discovery = await discoverRepository('https://github.com/o/r', 'main', {telemetry});
    const sources = await fetchRepositorySources({repo:discovery.repo, sha:discovery.sha, tree:discovery.tree, paths:['src/index.js'], telemetry});
    assert.equal(sources.files.length, 1);
    assert.ok(sources.warnings.some(warning => /skipped/.test(warning)));
    assert.equal(calls.some(url => url.includes('/issues?')), false);
    assert.equal(calls.some(url => url.includes('/pulls?')), false);
  } finally {
    globalThis.fetch = original;
    clearCache();
  }
});
