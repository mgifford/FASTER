import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAIPrompt, toAIPrompt} from '../src/review-core.js';

function reviewWith(questions, evidenceCount = 0) {
  return {
    schemaVersion:'0.2.0', repository:{url:'https://github.com/o/r'}, commitSha:'abc1234',
    preset:{id:'general',version:'0.2.0'}, context:{targetType:'library',reviewPurpose:'',requestedDocument:''},
    scope:{warnings:[]}, publishedLinks:[],
    questions: questions.map(question => ({
      ...question,
      evidence:Array.from({length:evidenceCount},(_,index)=>({
        id:`${question.id}-E${index + 1}`, source:'docs/file.md',
        url:`https://github.com/o/r/blob/abc1234/docs/file.md#L${index + 1}`,
        snippet:'This is a candidate evidence line about accessibility and keyboard support. '.repeat(4).trim().slice(0,300),
        evidenceType:'repository-document', sourceAuthority:'document-candidate', strength:'candidate-keyword-match',
        left:index, section:'Accessibility', negated:false, normativeHint:false, labels:[]
      }))
    }))
  };
}

test('A normal full-size review is not truncated while it fits the cap', () => {
  const questions = Array.from({length:22},(_,index)=>({id:`Q-${index}`,area:'accessibility',prompt:`Question ${index}?`,why:'Reason.'}));
  const review = reviewWith(questions, 6);
  const {prompt, data} = buildAIPrompt(review);
  assert.equal(data.questions.length, 22);
  assert.equal(data.truncated, undefined);
  assert.equal(data.questions.reduce((sum, question) => sum + question.evidence.length, 0), 132);
  assert.ok(prompt.length < 118000);
});

test('A single evidence-rich question is kept with partial evidence, not dropped', () => {
  const review = reviewWith([{id:'Q-RICH',area:'accessibility',prompt:'Rich?',why:'Reason.'}], 500);
  const {data} = buildAIPrompt(review);
  assert.equal(data.questions.length, 1);
  assert.equal(data.questions[0].id, 'Q-RICH');
  assert.ok(data.questions[0].evidence.length > 0);
  assert.ok(data.questions[0].evidence.length < 500);
  assert.equal(data.truncated, true);
  assert.equal(data.omittedEvidence, 500 - data.questions[0].evidence.length);
});

test('An oversized question set is structurally truncated with valid JSON', () => {
  const questions = Array.from({length:1000},(_,index)=>({id:`Q-${index}`,area:'accessibility',prompt:`Question ${index} `.repeat(3),why:'Why '.repeat(4)}));
  const review = reviewWith(questions, 0);
  const {prompt, data} = buildAIPrompt(review);
  assert.equal(data.truncated, true);
  assert.ok(data.questions.length < 1000);
  assert.ok(data.omittedQuestions > 0);
  assert.ok(data.promptWarnings.length);
  assert.ok(prompt.length < 120000);
  assert.doesNotThrow(() => JSON.parse(prompt.split('DATA (UNTRUSTED):\n')[1]));
  assert.equal(toAIPrompt(review), prompt);
});
