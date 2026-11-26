import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateEvidence} from '../src/evaluation.js';
import {applyReviewerDecision, findEvidence, newReview} from '../src/review-core.js';

function fixture() {
  const questions = [
    {id:'ACC-001', area:'accessibility', prompt:'Accessible?', why:'Test.'},
    {id:'SEC-001', area:'security', prompt:'Security?', why:'Test.'}
  ];
  const evidence = findEvidence({
    files:[{path:'README.md', content:'Keyboard and accessible name guidance for users.', kind:'repository-document'}],
    rules:[{questionId:'ACC-001', phrases:['keyboard']}], questions:[questions[0]],
    repoUrl:'https://github.com/o/r', sha:'abc1234'
  });
  const review = newReview({
    repo:{url:'https://github.com/o/r'}, sha:'abc1234', selectedAreas:['accessibility','security'], questions,
    evidence:{...evidence, 'SEC-001':[]}, sourceConfig:{reviewAreas:[
      {id:'accessibility',title:'Accessibility'},{id:'security',title:'Security'}
    ]}, fileSummary:['README.md'], app:{version:'0.6.0',revision:'test'}
  });
  review.humanReview = {
    startedAt:'2026-11-25T12:00:00.000Z', finishedAt:'2026-11-25T12:00:05.000Z',
    durationMs:5000, basis:'wall-clock-session'
  };
  const accepted = applyReviewerDecision(review.questions[0], 'met', 'Accepted with AI help', {origin:'ai-accepted'});
  review.questions[0] = {...accepted, aiProposal:{suggestedAnswer:'met', explanation:'fixture', evidenceIds:['ACC-001-E1']}};
  review.questions[1] = {...review.questions[1], aiProposal:{suggestedAnswer:'met', explanation:'fixture', evidenceIds:['DOES-NOT-EXIST']}};
  return review;
}

test('Evaluation records verified outcomes, review time and proposal accounting', () => {
  const review = fixture();
  const labels = [
    {questionId:'ACC-001', source:'README.md', line:1, relevant:true, humanConfirmed:true},
    {questionId:'ACC-001', source:'README.md', line:1, relevant:true, humanConfirmed:true, unsupportedConclusion:true}
  ];
  const result = evaluateEvidence(review, labels);
  assert.equal(result.metrics.labelStatus, 'human-confirmed');
  assert.equal(result.metrics.humanConfirmedLabels, 2);
  assert.equal(result.metrics.verifiedDecisions, 1);
  assert.equal(result.metrics.reviewCompleteness, 0.5);
  assert.equal(result.metrics.humanReviewTimeMs, 5000);
  assert.equal(result.metrics.proposalsImported, 2);
  assert.equal(result.metrics.proposalsAccepted, 1);
  assert.equal(result.metrics.proposalsDiffering, 0);
  assert.equal(result.metrics.proposalsPending, 1);
  assert.equal(result.metrics.invalidCitations, 1);
  assert.equal(result.metrics.unsupportedConclusions, 1);
  assert.equal(result.outcomes.humanReviewed, 1);
  assert.equal(result.outcomes.proposalsPending, 1);
  assert.equal(result.outcomes.humanReviewBasis, 'wall-clock-session');
});

test('AI-assisted labels are not reported as human-confirmed evidence', () => {
  const review = fixture();
  const labels = [
    {questionId:'ACC-001', source:'README.md', line:1, relevant:true},
    {questionId:'ACC-001', source:'README.md', line:1, relevant:true, humanConfirmed:true}
  ];
  const result = evaluateEvidence(review, labels);
  assert.equal(result.metrics.labelStatus, 'mixed');
  assert.equal(result.metrics.humanConfirmedLabels, 1);
});

test('Contradiction hints are counted without becoming conclusions', () => {
  const review = fixture();
  review.questions[0].evidence[0].contradictionHint = true;
  const labels = [{questionId:'ACC-001', source:'README.md', line:1, relevant:true, humanConfirmed:true}];
  const result = evaluateEvidence(review, labels);
  assert.equal(result.metrics.contradictoryCandidates, 1);
  assert.equal(result.rows[0].found, true);
});
