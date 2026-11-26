#!/usr/bin/env node
/**
 * Build a resource-aware mode record from a saved review and optional labels.
 * No network or model call. Missing quality/resource values remain null.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {evaluateEvidence} from '../src/evaluation.js';
import {REVIEW_MODES, validateModeRecord} from '../src/resource-comparison.js';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/evaluate-resources.mjs --review <review.json> [--labels <labels.json>] [--mode <id>] [--output <mode.json>] [--json]

Builds one mode record for the five-mode comparison. Quality labels are optional; without them
precision/recall and human-confirmed quality are unavailable, not zero. Resource values come only
from the review's resource section and its imported estimate.`);
  process.exit(0);
}
if (!value('--review')) {
  console.error('--review is required. Use --help for details.');
  process.exit(2);
}
const modes = new Set(['manual','deterministic-faster','prompt-based-ai','webmcp-assisted','local-ai']);
const mode = value('--mode') || 'deterministic-faster';
if (!modes.has(mode)) { console.error(`Unknown mode ${mode}.`); process.exit(2); }
try {
  const reviewPath = resolve(value('--review'));
  if (!existsSync(reviewPath)) {
    throw new Error(`Review file not found: ${reviewPath}. For a working example use evaluations/pilot-django-review.json.`);
  }
  const review = JSON.parse(readFileSync(reviewPath, 'utf8'));
  const labelsPath = value('--labels') ? resolve(value('--labels')) : null;
  if (labelsPath && !existsSync(labelsPath)) throw new Error(`Labels file not found: ${labelsPath}.`);
  const labels = labelsPath ? JSON.parse(readFileSync(labelsPath, 'utf8')) : null;
  const evaluation = labels ? evaluateEvidence(review, Array.isArray(labels) ? labels : labels.labels) : null;
  if (labels && (!Array.isArray(labels) && !Array.isArray(labels.labels))) throw new Error('Labels must be an array or contain a labels array.');
  const summary = review.resource?.summary || {};
  const estimate = review.resource?.estimate || null;
  const outcomes = evaluation?.outcomes || {
    questions: review.questions?.length ?? null,
    humanReviewed: review.questions?.filter(question => question.reviewState === 'human-reviewed').length ?? null,
    unresolved: review.questions?.filter(question => question.answer === 'needs-investigation').length ?? null,
    completeness: null,
    humanReviewTimeMs: review.humanReview?.durationMs ?? null,
    humanReviewBasis: review.humanReview?.basis ?? null,
    proposalsImported: review.questions?.filter(question => question.aiProposal).length ?? null,
    proposalsAccepted: review.questions?.filter(question => question.decisionOrigin === 'ai-accepted').length ?? null,
    proposalsDiffering: null,
    proposalsPending: null
  };
  const metrics = evaluation?.metrics || null;
  const remoteEnergy = Number.isFinite(estimate?.energy_wh?.mean) ? estimate.energy_wh.mean : null;
  const localEnergy = Number.isFinite(summary.local?.energy_wh) ? summary.local.energy_wh : null;
  const verified = outcomes.humanReviewed;
  const perDecision = remoteEnergy != null && verified > 0 ? remoteEnergy / verified
    : localEnergy != null && verified > 0 ? localEnergy / verified : null;
  const coverage = estimate?.coverage?.coverage != null
    ? `estimated ${Math.round(estimate.coverage.coverage * 100)}% of AI records`
    : (Object.keys(summary).length ? 'deterministic-workflow-only' : 'unavailable');
  const record = {
    schema_version: '1.0.0',
    mode,
    label: REVIEW_MODES.find(item => item.id === mode)?.label || mode,
    state: review.resource ? 'partial' : 'unavailable',
    target: {
      repository: review.repository?.url || null,
      commit_sha: review.commitSha || null,
      pack: review.preset ? {id: review.preset.id, version: review.preset.version} : null,
      review_execution_id: review.reviewExecutionId || null
    },
    quality: {
      precision: metrics?.precision ?? null,
      recall: metrics?.recall ?? null,
      labels: metrics?.labels ?? null,
      relevant: metrics?.relevantLabels ?? null,
      found: metrics?.foundRelevant ?? null,
      missed: metrics?.missedRelevant ?? null,
      false_positives: metrics?.falsePositives ?? null,
      invalid_citations: metrics?.invalidCitations ?? null,
      unsupported_conclusions: metrics?.unsupportedConclusions ?? null,
      misleading_citations: metrics?.misleadingCitations ?? null,
      contradictory_candidates: metrics?.contradictoryCandidates ?? null,
      label_status: metrics?.labelStatus ?? 'unavailable',
      human_confirmed: metrics?.labelStatus === 'human-confirmed'
    },
    outcomes: {
      questions: outcomes.questions,
      human_reviewed: outcomes.humanReviewed,
      unresolved: outcomes.unresolved,
      completeness: outcomes.completeness,
      proposals_imported: outcomes.proposalsImported,
      proposals_accepted: outcomes.proposalsAccepted,
      proposals_differing: outcomes.proposalsDiffering,
      proposals_pending: outcomes.proposalsPending,
      human_review_time_ms: outcomes.humanReviewTimeMs,
      human_review_basis: outcomes.humanReviewBasis
    },
    resources: {
      github_requests: summary.github?.requests ?? null,
      documents_retrieved: summary.retrieval?.documents_retrieved ?? summary.evidence?.documents ?? null,
      evidence_candidates: summary.evidence?.candidates ?? null,
      evidence_processing_ms: summary.evidence?.duration_ms ?? null,
      workflow_steps_ms: null,
      ai_requests: summary.ai?.requests ?? null,
      tokens: summary.ai?.token_sums ? {
        input_total: summary.ai.token_sums.input_total,
        uncached_input: summary.ai.token_sums.uncached_input,
        cache_creation: summary.ai.token_sums.cache_creation,
        cache_read: summary.ai.token_sums.cache_read,
        output: summary.ai.token_sums.output,
        reasoning: summary.ai.token_sums.reasoning
      } : null,
      remote_inference_energy_wh: remoteEnergy,
      local_energy_wh: localEnergy,
      measurement_coverage: coverage
    },
    functional_units: {
      energy_per_human_verified_decision_wh: perDecision,
      basis: perDecision == null ? 'unavailable' : remoteEnergy != null ? 'remote-inference-estimate' : 'local-codecarbon-estimate',
      coverage: estimate?.coverage?.coverage ?? null
    },
    source: 'review JSON' + (labels ? ' + labels' : ''),
    limitations: [
      'Missing values are null, not zero.',
      'Wall-clock time is not CPU time or energy.',
      'AI-assisted labels are not human-confirmed quality evidence.',
      'Local and remote energy are separate and are never added.'
    ]
  };
  validateModeRecord(record);
  const text = JSON.stringify(record, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    mkdirSync(dirname(outputPath), {recursive:true});
    writeFileSync(outputPath, text + '\n');
    console.error(`Wrote ${outputPath}`);
  }
  if (args.includes('--json') || !value('--output')) console.log(text);
} catch (error) {
  console.error(`Resource evaluation failed: ${error.message}`);
  process.exitCode = 1;
}
