import test from 'node:test';
import assert from 'node:assert/strict';
import {newReview, toMarkdown, validateSavedReview} from '../src/review-core.js';

const question = {id:'ACC-001', area:'accessibility', prompt:'Accessible?', why:'Test.'};
function review() {
  return newReview({
    repo:{url:'https://github.com/o/r'}, sha:'abc1234', selectedAreas:['accessibility'], questions:[question],
    evidence:{'ACC-001':[]}, sourceConfig:{reviewAreas:[{id:'accessibility',title:'Accessibility'}]},
    fileSummary:['README.md'], app:{version:'0.6.0',revision:'test'}
  });
}

test('Reviews start with an unstarted wall-clock timing record', () => {
  const value = review();
  assert.deepEqual(value.humanReview, {
    startedAt: null, finishedAt: null, durationMs: null, basis: 'wall-clock-session'
  });
});

test('Human review timing survives validation and exports as wall-clock time', () => {
  const value = review();
  value.humanReview = {
    startedAt: '2026-11-25T12:00:00.000Z',
    finishedAt: '2026-11-25T12:02:05.000Z',
    durationMs: 125000,
    basis: 'wall-clock-session'
  };
  assert.equal(validateSavedReview(value), value);
  const markdown = toMarkdown(value);
  assert.match(markdown, /Human review time: 125\.0 s/);
  assert.match(markdown, /not pure task time/);
});

test('Invalid human review timing is rejected', () => {
  const value = review();
  value.humanReview = {startedAt: 'not-a-date', finishedAt: null, durationMs: -1, basis: 'wall-clock-session'};
  assert.throws(() => validateSavedReview(value), /human review/);
});

test('A saved review without timing remains compatible', () => {
  const value = review();
  delete value.humanReview;
  assert.equal(validateSavedReview(value), value);
  assert.match(toMarkdown(value), /Human review time: Not recorded/);
});
