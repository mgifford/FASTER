import {REVIEW_STATES} from './review-core.js';

function normalized(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase();
}

function matchesLabel(candidate, label) {
  if (candidate.questionId !== label.questionId) return false;
  if (label.source && !normalized(candidate.source).includes(normalized(label.source))) return false;
  if (label.line !== null && label.line !== undefined && Number(label.line) !== Number(candidate.line)) return false;
  return true;
}

function ratio(numerator, denominator) {
  return denominator ? numerator / denominator : null;
}

function questionMetrics(labels, candidates, questionId) {
  const relevant = labels.filter(label => label.questionId === questionId && label.relevant);
  const found = relevant.filter(label => label.found);
  const questionCandidates = candidates.filter(candidate => candidate.questionId === questionId);
  const labelled = questionCandidates.filter(candidate => candidate.relevance !== null);
  const truePositives = labelled.filter(candidate => candidate.relevance === true).length;
  const falsePositives = labelled.filter(candidate => candidate.relevance === false).length;
  return {
    relevantLabels: relevant.length,
    foundRelevant: found.length,
    missedRelevant: relevant.length - found.length,
    candidates: questionCandidates.length,
    truePositives,
    falsePositives,
    precision: ratio(truePositives, truePositives + falsePositives),
    recall: ratio(found.length, relevant.length)
  };
}

export function evaluateEvidence(review, labels) {
  if (!review || !Array.isArray(review.questions)) throw new Error('Expected a review object with a questions array.');
  if (!Array.isArray(labels) || !labels.length) throw new Error('Expected a non-empty labels array.');
  const knownQuestions = new Set(review.questions.map(question => question.id));
  const candidates = [];
  for (const question of review.questions) {
    for (const evidence of question.evidence || []) {
      candidates.push({
        questionId: question.id,
        evidenceId: evidence.id,
        source: evidence.source,
        line: evidence.line,
        snippet: evidence.snippet,
        url: evidence.url,
        evidenceType: evidence.evidenceType,
        matchedTerms: evidence.matchedTerms || [],
        negated: Boolean(evidence.negated),
        contradictionHint: Boolean(evidence.contradictionHint),
        normativeHint: Boolean(evidence.normativeHint)
      });
    }
  }
  const used = new Set();
  const rows = labels.map(label => {
    const match = candidates.find(candidate => !used.has(candidate) && matchesLabel(candidate, label));
    if (match) used.add(match);
    return {
      ...label,
      questionKnown: knownQuestions.has(label.questionId),
      found: Boolean(match),
      evidenceId: match?.evidenceId || null,
      snippet: match?.snippet || null
    };
  });
  const labelledCandidates = candidates.map(candidate => {
    const label = rows.find(row => row.questionKnown && matchesLabel(candidate, row));
    return {...candidate, relevance: label ? label.relevant : null, label: label?.label || null};
  });
  const relevantLabels = rows.filter(row => row.relevant);
  const foundRelevant = relevantLabels.filter(row => row.found);
  const truePositives = labelledCandidates.filter(candidate => candidate.relevance === true).length;
  const falsePositives = labelledCandidates.filter(candidate => candidate.relevance === false).length;
  const unlabelled = labelledCandidates.filter(candidate => candidate.relevance === null).length;
  const humanConfirmedLabels = rows.filter(row => row.humanConfirmed === true).length;
  const labelStatus = rows.length === 0 ? 'unavailable'
    : humanConfirmedLabels === rows.length ? 'human-confirmed'
      : humanConfirmedLabels > 0 ? 'mixed' : 'ai-assisted-unconfirmed';
  const humanReviewed = review.questions.filter(question => question.reviewState === 'human-reviewed');
  const questionsWithProposals = review.questions.filter(question => question.aiProposal);
  const acceptedProposals = review.questions.filter(question => question.decisionOrigin === 'ai-accepted');
  const proposalsDiffering = questionsWithProposals.filter(question => question.reviewState === 'human-reviewed' && question.answer !== question.aiProposal.suggestedAnswer);
  const pendingProposals = questionsWithProposals.filter(question => question.reviewState !== 'human-reviewed');
  const humanReviewTimeMs = Number.isFinite(review.humanReview?.durationMs) ? review.humanReview.durationMs : null;
  const metrics = {
    labels: rows.length,
    humanConfirmedLabels,
    labelStatus,
    relevantLabels: relevantLabels.length,
    foundRelevant: foundRelevant.length,
    missedRelevant: relevantLabels.length - foundRelevant.length,
    candidates: candidates.length,
    labelledCandidates: truePositives + falsePositives,
    unlabelledCandidates: unlabelled,
    truePositives,
    falsePositives,
    precision: ratio(truePositives, truePositives + falsePositives),
    recall: ratio(foundRelevant.length, relevantLabels.length),
    contradictoryCandidates: candidates.filter(candidate => candidate.contradictionHint).length,
    verifiedDecisions: humanReviewed.length,
    verifiedNeedsInvestigation: humanReviewed.filter(question => question.answer === 'needs-investigation').length,
    reviewCompleteness: review.questions.length ? humanReviewed.length / review.questions.length : null,
    humanReviewTimeMs,
    proposalsImported: questionsWithProposals.length,
    proposalsAccepted: acceptedProposals.length,
    proposalsDiffering: proposalsDiffering.length,
    proposalsPending: pendingProposals.length,
    invalidCitations: 0,
    unsupportedConclusions: rows.filter(row => row.unsupportedConclusion === true).length,
    misleadingCitations: rows.filter(row => row.misleadingCitation === true).length
  };
  const questionIds = [...new Set([...knownQuestions, ...rows.map(row => row.questionId)])];
  const byQuestion = questionIds.map(id => ({questionId:id, ...questionMetrics(rows, labelledCandidates, id)}));

  const proposals = [];
  for (const question of review.questions) {
    if (!question.aiProposal) continue;
    const proposal = question.aiProposal;
    const issues = [];
    if (!knownQuestions.has(question.id)) issues.push('unknown question');
    if (!REVIEW_STATES.includes(proposal.suggestedAnswer)) issues.push('invalid suggestedAnswer');
    if (!Array.isArray(proposal.evidenceIds)) issues.push('evidenceIds is not an array');
    else {
      const evidenceIds = new Set((question.evidence || []).map(evidence => evidence.id));
      if (proposal.evidenceIds.some(id => !evidenceIds.has(id))) issues.push('cites unknown evidence');
    }
    const binding = proposal.importedFor;
    if (!binding) issues.push('missing import binding');
    else if (binding.repository !== review.repository?.url || binding.commitSha !== review.commitSha || (binding.presetId || null) !== (review.preset?.id || null) || (binding.presetVersion || null) !== (review.preset?.version || null)) issues.push('binding does not match review');
    if (issues.some(issue => issue === 'cites unknown evidence')) metrics.invalidCitations++;
    proposals.push({
      questionId:question.id, suggestedAnswer:proposal.suggestedAnswer, issues, valid:issues.length === 0,
      humanAnswer:question.answer, humanReviewed:question.reviewState === 'human-reviewed',
      accepted:question.decisionOrigin === 'ai-accepted',
      differsFromHuman:question.reviewState === 'human-reviewed' && question.answer !== proposal.suggestedAnswer
    });
  }
  return {
    repository: review.repository?.url || null,
    commitSha: review.commitSha || null,
    reviewId: review.reviewId || null,
    reviewExecutionId: review.reviewExecutionId || null,
    rows,
    candidates: labelledCandidates,
    metrics,
    outcomes: {
      questions: review.questions.length,
      humanReviewed: humanReviewed.length,
      unresolved: review.questions.filter(question => question.answer === 'needs-investigation').length,
      completeness: metrics.reviewCompleteness,
      humanReviewTimeMs,
      humanReviewBasis: review.humanReview?.basis || null,
      proposalsImported: metrics.proposalsImported,
      proposalsAccepted: metrics.proposalsAccepted,
      proposalsDiffering: metrics.proposalsDiffering,
      proposalsPending: metrics.proposalsPending
    },
    byQuestion,
    aiProposals: {
      total: proposals.length,
      valid: proposals.filter(proposal => proposal.valid).length,
      invalid: proposals.filter(proposal => !proposal.valid).length,
      proposals
    }
  };
}
