import test from 'node:test';
import assert from 'node:assert/strict';
import {sha256Hex, stableStringify, byteLength, reviewIdFor, canonicalReviewProvenance, createExecutionId} from '../src/resource-ids.js';

test('SHA-256 matches standard vectors and UTF-8 input', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex('The quick brown fox jumps over the lazy dog'), 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592');
  assert.equal(sha256Hex('é'), '4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c');
  assert.equal(byteLength('é'), 2);
});

test('Stable stringify is independent of insertion order', () => {
  assert.equal(stableStringify({b:1,a:{d:2,c:[3,{f:4,e:5}]}}), stableStringify({a:{c:[3,{e:5,f:4}],d:2},b:1}));
});

test('Review identity is deterministic but changes with provenance', () => {
  const base = canonicalReviewProvenance({
    repository: 'https://github.com/o/r', commitSha: 'abc1234', app: {version:'0.4.0', revision:'dev'},
    preset: {id:'general', version:'0.2.0'}, selectedAreas:['security','accessibility'],
    questionIds:['SEC-001','ACC-001'], fileSummary:['README.md'], scopePath:'', method:'deterministic-faster'
  });
  const id = reviewIdFor(base);
  assert.match(id, /^rv-[0-9a-f]{32}$/);
  const reordered = canonicalReviewProvenance({
    repository: 'https://github.com/o/r', commitSha: 'abc1234', app: {version:'0.4.0', revision:'dev'},
    preset: {id:'general', version:'0.2.0'}, selectedAreas:['accessibility','security'],
    questionIds:['ACC-001','SEC-001'], fileSummary:['README.md'], scopePath:'', method:'deterministic-faster'
  });
  assert.equal(reviewIdFor(reordered), id);
  assert.notEqual(reviewIdFor({...base, commit_sha:'def5678'}), id);
  assert.notEqual(reviewIdFor({...base, method:'prompt-based-ai'}), id);
});

test('Execution identifiers are execution-scoped, not provenance hashes', () => {
  const a = createExecutionId();
  const b = createExecutionId();
  assert.match(a, /^rex-/);
  assert.notEqual(a, b);
});
