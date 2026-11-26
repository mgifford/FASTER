import test from 'node:test';
import assert from 'node:assert/strict';
import {createTelemetry, webmcpInvocationKey} from '../src/resource-telemetry.js';
import {createPromptEvent, normalizeAIUsage} from '../src/resource-evidence.js';
import {buildAIPrompt, newReview} from '../src/review-core.js';

const question = {id:'ACC-001', area:'accessibility', prompt:'Accessible name?', why:'Test.'};
function reviewFixture(executionId = 'rex-test') {
  const promptData = null;
  const review = newReview({
    repo:{url:'https://github.com/o/r'}, sha:'abc1234', selectedAreas:['accessibility'], questions:[question],
    evidence:{'ACC-001':[]}, sourceConfig:{reviewAreas:[{id:'accessibility',title:'Accessibility'}]},
    fileSummary:['README.md'], app:{version:'0.4.0',revision:'test'}, reviewExecutionId:executionId
  });
  return review;
}

test('Telemetry counts GitHub, cache and evidence metadata without storing content', () => {
  const telemetry = createTelemetry({reviewExecutionId:'rex-test', reviewId:'rv-test', app:{version:'0.4.0',revision:'test'}});
  telemetry.recordGithubRequest({requestType:'repository', status:200, ok:true, durationMs:12.5, responseBytes:120, decodedBytes:150});
  telemetry.recordGithubRequest({requestType:'blob', status:200, ok:true, durationMs:3, retryCount:1});
  telemetry.recordCache({kind:'blob', hit:true, bytes:100});
  telemetry.recordCache({kind:'tree', hit:false});
  telemetry.recordInventory({discovered:10, documents:3, code:2, skippedLarge:1, skippedUnsupported:4, skippedEmpty:0});
  telemetry.recordRetrieval({documents:3, code:1, issues:2, pullRequests:1});
  telemetry.recordEvidenceProcessing({documents:2, document_bytes:500, rules:20, questions:2, candidates:7, duplicates_removed:2, negated_hints:1, normative_hints:1, contradiction_hints:1, duration_ms:4.2, source_categories:{'repository-document':2}});
  telemetry.recordExport({format:'markdown', bytes:2048});
  const summary = telemetry.summary;
  assert.equal(summary.github.requests, 2);
  assert.equal(summary.github.by_type.repository, 1);
  assert.equal(summary.github.response_bytes, 120);
  assert.equal(summary.github.decoded_bytes, 150);
  assert.equal(summary.github.cache_hits, 1);
  assert.equal(summary.github.cache_misses, 1);
  assert.equal(summary.evidence.candidates, 7);
  assert.equal(summary.evidence.duplicates_removed, 2);
  assert.equal(summary.retrieval.documents_discovered, 10);
  assert.equal(summary.retrieval.documents_retrieved, 3);
  assert.equal(summary.retrieval.documents_skipped, 5);
  assert.equal(summary.retrieval.issues_retrieved, 2);
  assert.equal(summary.retrieval.pull_requests_retrieved, 1);
  assert.equal(summary.exports.markdown, 1);
  assert.equal(summary.exports.bytes, 2048);
  const snapshot = telemetry.snapshot();
  assert.equal(snapshot.events.length, 8);
  assert.equal(snapshot.monitoring.events_bytes > 0, true);
  assert.equal(typeof snapshot.monitoring.collector_overhead_ms, 'number');
  const json = JSON.stringify(snapshot);
  assert.doesNotMatch(json, /README\.md|snippet|SECRET|Ada|\/Users\//);
});

test('Bounded telemetry keeps summary counters and reports dropped events', () => {
  const telemetry = createTelemetry({maxEvents:2});
  telemetry.recordGithubRequest({requestType:'repository', status:200, ok:true});
  telemetry.recordGithubRequest({requestType:'tree', status:200, ok:true});
  telemetry.recordGithubRequest({requestType:'blob', status:200, ok:true});
  const snapshot = telemetry.snapshot();
  assert.equal(snapshot.events.length, 2);
  assert.equal(snapshot.summary.github.requests, 3);
  assert.equal(snapshot.monitoring.dropped_events, 1);
  assert.equal(snapshot.quality.completeness, 'partial');
});

test('WebMCP telemetry detects repeated reads without recording inputs or outputs', async () => {
  const {registerWebMCP} = await import('../src/webmcp.js');
  const review = reviewFixture();
  review.questions[0].evidence = [{id:'ACC-001-E1', source:'README.md', url:'https://github.com/o/r/blob/abc1234/README.md#L1', snippet:'accessible name guidance', evidenceType:'repository-document', sourceAuthority:'document-candidate', strength:'candidate-keyword-match', line:1, labels:[]}];
  const telemetry = createTelemetry({reviewExecutionId:review.reviewExecutionId, reviewId:review.reviewId});
  const tools = [];
  globalThis.document = {modelContext:{
    async registerTool(tool) { tools.push(tool); },
    addEventListener() {},
    removeEventListener() {}
  }};
  try {
    const state = await registerWebMCP(() => review, () => [], {telemetry});
    assert.equal(state.available, true);
    const tool = tools.find(item => item.name === 'get_question_evidence');
    const first = await tool.execute({questionId:'ACC-001', maxResults:1});
    const second = await tool.execute({questionId:'ACC-001', maxResults:1});
    assert.equal(first.evidence.length, 1);
    assert.equal(second.evidence.length, 1);
    const summary = telemetry.summary.webmcp;
    assert.equal(summary.invocations, 2);
    assert.equal(summary.repeated_reads, 1);
    assert.equal(summary.failures, 0);
    const snapshot = JSON.stringify(telemetry.snapshot());
    assert.doesNotMatch(snapshot, /accessible name guidance/);
    assert.equal(webmcpInvocationKey({tool:'x', input:{a:1}, review}), webmcpInvocationKey({tool:'x', input:{a:1}, review}));
  } finally {
    delete globalThis.document;
  }
});

test('WebMCP failures are counted and still propagate', async () => {
  const {registerWebMCP} = await import('../src/webmcp.js');
  const telemetry = createTelemetry();
  const tools = [];
  globalThis.document = {modelContext:{
    async registerTool(tool) { tools.push(tool); },
    addEventListener() {},
    removeEventListener() {}
  }};
  try {
    await registerWebMCP(() => ({reviewExecutionId:'rex-x', reviewRevision:0, questions:null, questionnaireSources:[]}), () => [], {telemetry});
    const tool = tools.find(item => item.name === 'get_review_overview');
    await assert.rejects(() => tool.execute({}));
    assert.equal(telemetry.summary.webmcp.failures, 1);
  } finally { delete globalThis.document; }
});

test('Prompt events record size and hash but never prompt text', () => {
  const review = reviewFixture('rex-prompt');
  const {prompt, data} = buildAIPrompt(review);
  const generated = createPromptEvent({review, prompt, data, action:'generated'});
  assert.equal(generated.event_type, 'prompt-generated');
  assert.equal(generated.measurements.prompt.bytes, Buffer.byteLength(prompt, 'utf8'));
  assert.match(generated.measurements.prompt.hash, /^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(generated).includes('UNTRUSTED DATA'), false);
  assert.equal(generated.measurements.prompt.questions, 1);
  const downloaded = createPromptEvent({review, prompt, data, action:'downloaded'});
  assert.notEqual(generated.event_id, downloaded.event_id);
  assert.equal(downloaded.event_type, 'prompt-downloaded');
});

test('Imported AI usage is counted and duplicate events are rejected', () => {
  const telemetry = createTelemetry({reviewExecutionId:'rex-ai'});
  const event = normalizeAIUsage({
    provider:'example', model:{requested:'synthetic-model-a'}, request_id:'r1',
    session_id:'s1', occurred_at:'2026-11-25T00:00:00Z',
    usage:{input_tokens:1000, cache_creation_input_tokens:0, cache_read_input_tokens:0, output_tokens:100}
  }, {reviewExecutionId:'rex-ai'});
  assert.equal(telemetry.addEvent(event), true);
  assert.equal(telemetry.addEvent(event), false);
  const summary = telemetry.summary;
  assert.equal(summary.ai.events, 1);
  assert.equal(summary.ai.requests, 1);
  assert.equal(summary.ai.token_sums.uncached_input, 1000);
  assert.equal(summary.ai.token_sums.output, 100);
});

test('Hydrating telemetry from saved events preserves totals', () => {
  const first = createTelemetry({reviewExecutionId:'rex-h'});
  first.recordGithubRequest({requestType:'repository', status:200, ok:true, responseBytes:10});
  const snapshot = first.snapshot();
  const second = createTelemetry({reviewExecutionId:'rex-h', events:snapshot.events});
  assert.equal(second.summary.github.requests, 1);
  assert.equal(second.summary.github.response_bytes, 10);
  assert.equal(second.snapshot().events.length, 1);
});

test('Telemetry rejects events from another execution', () => {
  const telemetry = createTelemetry({reviewExecutionId:'rex-a'});
  assert.throws(() => telemetry.addEvent({
    schema_version:'1.0.0', event_type:'github-request', event_id:'a'.repeat(64),
    review_execution_id:'rex-b', measurements:{github:{}}
  }), /different review execution/);
});
