import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  aggregateAIUsage, createPromptEvent, dedupeResourceEvents, normalizeAIUsage, publicResourceEvent,
  reconcileAIUsage, toResourceEvidenceExport, validateAIUsageEvent, validateResourceSnapshot
} from '../src/resource-evidence.js';
import {buildAIPrompt, newReview, toMarkdown, validateSavedReview} from '../src/review-core.js';
import {createTelemetry} from '../src/resource-telemetry.js';

const examples = JSON.parse(readFileSync(new URL('../data/resource/examples/synthetic-ai-usage.json', import.meta.url), 'utf8'));
const question = {id:'ACC-001', area:'accessibility', prompt:'Accessible name?', why:'Test.'};
function normalize(record, execution = 'rex-test') {
  return normalizeAIUsage(record, {reviewExecutionId:execution, reviewId:'rv-test'});
}
function reviewFixture(execution = 'rex-test') {
  return newReview({
    repo:{url:'https://github.com/o/r'}, sha:'abc1234', selectedAreas:['accessibility'], questions:[question],
    evidence:{'ACC-001':[]}, sourceConfig:{reviewAreas:[{id:'accessibility',title:'Accessibility'}]},
    fileSummary:['README.md'], app:{version:'0.4.0',revision:'test'}, reviewExecutionId:execution
  });
}

test('Provider records normalize to explicit token categories', () => {
  const [anthropic, openai] = examples.map(record => normalize(record));
  assert.equal(anthropic.normalization.adapter, 'anthropic');
  assert.equal(anthropic.tokens.input_total, 17000);
  assert.equal(anthropic.tokens.uncached_input, 12000);
  assert.equal(anthropic.tokens.cache_creation, 2000);
  assert.equal(anthropic.tokens.cache_read, 3000);
  assert.equal(anthropic.tokens.output, 800);
  assert.equal(anthropic.tokens.reasoning_included_in_output, null);
  assert.equal(openai.normalization.adapter, 'openai');
  assert.equal(openai.tokens.input_total, 9000);
  assert.equal(openai.tokens.uncached_input, 8000);
  assert.equal(openai.tokens.cache_read, 1000);
  assert.equal(openai.tokens.output, 600);
  assert.equal(openai.tokens.reasoning, 200);
  assert.equal(openai.tokens.reasoning_included_in_output, true);
  assert.ok(validateAIUsageEvent(anthropic).ok);
});

test('Missing values remain null while measured zero stays zero', () => {
  const event = normalize({
    provider:'example', model:'synthetic-model-a', request_id:'r-zero', occurred_at:'2026-11-25T00:00:00Z',
    usage:{output_tokens:0}
  });
  assert.equal(event.tokens.output, 0);
  assert.equal(event.tokens.input_total, null);
  assert.equal(event.tokens.cache_read, null);
  assert.equal(event.quality.completeness, 'partial');
  assert.ok(event.quality.missing.includes('tokens.input_total'));
});

test('A canonical token object is not re-read as a provider-specific payload', () => {
  const event = normalize({
    provider:'openai', model:'synthetic-model-a', request_id:'r-canonical', occurred_at:'2026-11-25T00:00:00Z',
    tokens:{input_total:1000, uncached_input:900, cache_creation:0, cache_read:100, output:50, reasoning:10, reasoning_included_in_output:true, basis:'provider-reported'}
  });
  assert.equal(event.normalization.adapter, 'generic');
  assert.equal(event.tokens.input_total, 1000);
  assert.equal(event.tokens.cache_read, 100);
  assert.equal(event.tokens.output, 50);
  assert.equal(event.tokens.reasoning, 10);
});

test('Event IDs are deterministic and conflicting content is rejected', () => {
  const first = normalize(examples[0]);
  const second = normalize(examples[0]);
  assert.equal(first.event_id, second.event_id);
  const deduped = dedupeResourceEvents([first, second]);
  assert.equal(deduped.events.length, 1);
  assert.equal(deduped.duplicates.length, 1);
  const conflict = JSON.parse(JSON.stringify(first));
  conflict.tokens.output = 999;
  assert.throws(() => dedupeResourceEvents([first, conflict]), /conflicting content/);
});

test('Request-level usage supersedes its session summary and is never double counted', () => {
  const base = {
    provider:'example', model:'synthetic-model-a', session_id:'s-1', occurred_at:'2026-11-25T00:00:00Z',
    usage:{input_tokens:1000, cache_creation_input_tokens:0, cache_read_input_tokens:0, output_tokens:100}
  };
  const request = normalize({...base, request_id:'r-1'});
  const session = normalize({...base, usage_scope:'session', workload:'chat.light'});
  const reconciled = reconcileAIUsage([request, session]);
  assert.equal(reconciled.find(event => event.usage_scope === 'session').accounting.counted, false);
  const aggregate = aggregateAIUsage(reconciled);
  assert.equal(aggregate.requests, 1);
  assert.equal(aggregate.sessions, 0);
  assert.equal(aggregate.tokens.uncached_input, 1000);
  assert.equal(aggregate.tokens.output, 100);
});

test('Aggregation does not turn missing categories into zero or add reasoning twice', () => {
  const a = normalize({...examples[0], request_id:'r-a'});
  const b = normalize({...examples[1], request_id:'r-b'});
  const aggregate = aggregateAIUsage([a, b]);
  assert.equal(aggregate.tokens.output, 1400);
  assert.equal(aggregate.tokens.reasoning, null);
  assert.equal(aggregate.tokens.cache_creation, null);
  assert.equal(aggregate.tokens_complete, false);
  assert.equal(aggregate.quality.completeness, 'partial');
  assert.match(aggregate.reasoning_handling, /never added to output/);
});

test('Prompt events contain metadata but no prompt content', () => {
  const review = reviewFixture('rex-prompt');
  const {prompt, data} = buildAIPrompt(review);
  const event = createPromptEvent({review, prompt, data, action:'generated'});
  const json = JSON.stringify(event);
  assert.match(json, /"prompt"/);
  assert.equal(json.includes('UNTRUSTED DATA'), false);
  assert.equal(event.measurements.prompt.question_ids[0], 'ACC-001');
  assert.equal(event.review_execution_id, 'rex-prompt');
  assert.equal(event.review_id, review.reviewId);
});

test('Public resource export uses an allowlist and strips review content', () => {
  const event = normalize(examples[0]);
  event.prompt = 'SECRET PROMPT';
  event.response = 'SECRET RESPONSE';
  event.reviewer = 'Ada';
  event.path = '/Users/ada/private';
  event.snippet = 'private source';
  const exported = publicResourceEvent(event);
  const json = JSON.stringify(exported);
  assert.doesNotMatch(json, /SECRET|Ada|private source|\/Users\//);
  assert.equal(exported.tokens.output, 800);
  const bundle = toResourceEvidenceExport({review_execution_id:'rex-test', review_id:'rv-test', events:[event], summary:{}, quality:{}, generated_at:'2026-11-25T00:00:00Z'});
  assert.equal(bundle.events.length, 1);
  assert.doesNotMatch(JSON.stringify(bundle), /SECRET|Ada|private source/);
});

test('Portfolio export binds resources, verified outcomes and functional units', () => {
  const review = reviewFixture('rex-portfolio');
  review.questions[0] = {...review.questions[0], reviewState:'human-reviewed', answer:'needs-investigation'};
  const reviewResource = {
    review_id: review.reviewId,
    review_execution_id: review.reviewExecutionId,
    method: 'deterministic-faster',
    app: review.app,
    summary: {local:{measurements:0, energy_wh:null}},
    estimate: {method:'token-intensity-v1', status:'partial', energy_wh:{mean:1.0}, coverage:{coverage:0.5}},
    quality: {notes:['partial'], missing:[], completeness:'partial'},
    events: [],
    generated_at: '2026-11-25T00:00:00Z'
  };
  const bundle = toResourceEvidenceExport(reviewResource, review);
  assert.equal(bundle.repository, 'https://github.com/o/r');
  assert.equal(bundle.commit_sha, 'abc1234');
  assert.equal(bundle.workload_category, 'repository-review');
  assert.equal(bundle.verified_outcomes.human_reviewed, 1);
  assert.equal(bundle.functional_units.energy_per_human_verified_decision_wh, 1);
  assert.equal(bundle.functional_units.coverage, 0.5);
  assert.match(bundle.functional_units.note, /Partial estimate/);
  assert.equal(bundle.reporting_period, null);
});

test('A saved review accepts a validated resource section and rejects mismatched execution', () => {
  const review = reviewFixture('rex-saved');
  const telemetry = createTelemetry({reviewExecutionId:'rex-saved', reviewId:review.reviewId});
  telemetry.recordGithubRequest({requestType:'repository', status:200, ok:true});
  review.resource = telemetry.snapshot();
  assert.equal(validateSavedReview(review), review);
  const bad = JSON.parse(JSON.stringify(review));
  bad.resource.review_execution_id = 'rex-other';
  assert.throws(() => validateSavedReview(bad), /different execution/);
});

test('Resource snapshot validation rejects malformed event lists', () => {
  const telemetry = createTelemetry({reviewExecutionId:'rex-v'});
  telemetry.recordGithubRequest({requestType:'repository', status:200, ok:true});
  const snapshot = telemetry.snapshot();
  assert.equal(validateResourceSnapshot(snapshot).schema_version, '1.0.0');
  assert.throws(() => validateResourceSnapshot({...snapshot, events:[{event_type:'unknown'}]}));
});

test('Markdown export includes resource metadata and unavailable states', () => {
  const review = reviewFixture('rex-md');
  const telemetry = createTelemetry({reviewExecutionId:'rex-md', reviewId:review.reviewId});
  telemetry.recordGithubRequest({requestType:'repository', status:200, ok:true, responseBytes:42});
  review.resource = telemetry.snapshot();
  const markdown = toMarkdown(review);
  assert.match(markdown, /## Resource accounting/);
  assert.match(markdown, /rex-md/);
  assert.match(markdown, /GitHub API requests: 1/);
  assert.match(markdown, /Remote inference energy: unavailable/);
  assert.match(markdown, /not energy measurements/);
});
