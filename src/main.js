import { discoverRepository, fetchRepositorySources } from './github.js';
import { buildAIPrompt, findEvidence, hasReviewableDocuments, newReview, applyReviewerDecision, validateAIProposals, validateSavedReview, extractPublishedLinks, toMarkdown } from './review-core.js';
import { registerWebMCP } from './webmcp.js';
import { byteLength, canonicalReviewProvenance, createExecutionId, reviewIdFor } from './resource-ids.js';
import { createTelemetry } from './resource-telemetry.js';
import { assertNonOverlappingMeasurements, createPromptEvent, dedupeResourceEvents, normalizeAIUsage, normalizeCodeCarbonRows, reconcileAIUsage, toResourceEvidenceExport } from './resource-evidence.js';
import { estimateAIEnergy, validateCleerDataset, validateTokenIntensityDataset } from './cleer-estimator.js';

const $ = id => document.getElementById(id);
let review = null;
let controller = null;
let currentConfig = null;
let discovery = null;
let selectedDocuments = new Set();
let isBusy = false;
let appMeta = {version:'unknown', revision:'unknown', source:'https://github.com/mgifford/FASTER'};
let telemetry = null;
let pendingTelemetry = null;
let factorDataset = null;
let factorName = '';
const node = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null) el.textContent = String(text);
  if (className) el.className = className;
  return el;
};

function makeLink(url, text) {
  const link = node('a', text);
  // Only permit known HTTPS source links; no HTML from repositories is ever rendered.
  try { const u=new URL(url); if (u.protocol !== 'https:') throw Error(); link.href=u.href; link.target='_blank'; link.rel='noopener noreferrer'; }
  catch { link.textContent=`${text} (invalid link)`; }
  return link;
}
function updateMessage(text) { $('progress').textContent=text; }
function blobDownload(filename, text, type='text/plain') {
  const blob = new Blob([text], {type:`${type};charset=utf-8`});
  const url=URL.createObjectURL(blob); const a=node('a'); a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function fileBase() {
  const owner = review?.repository?.owner || 'review';
  const repo = review?.repository?.repo || 'repo';
  const sha = String(review?.commitSha || 'unknown').slice(0, 8);
  return `${owner}-${repo}-${sha}-horizontal-review`;
}
function setBusy(busy) {
  isBusy=busy;
  $('scan-button').disabled=busy;
  $('cancel-button').disabled=!busy;
  const analyze=$('analyze-selected'); if(analyze) analyze.disabled=busy||!selectedDocuments.size;
  const cancelSelected=$('cancel-selected'); if(cancelSelected) cancelSelected.disabled=!busy;
}
function statusLabel(s) { return ({'needs-investigation':'Needs investigation','met':'Met','not-met':'Not met','not-applicable':'Not applicable'})[s] || s; }

let presetRegistry = [];

async function loadPreset(presetId) {
  const preset = presetRegistry.find(p => p.id === presetId);
  if (!preset) throw new Error('Unknown review pack.');
  const [sources, questions, rules] = await Promise.all(
    [preset.sources, preset.questions, preset.rules].map(path => fetch(path).then(r => {
      if (!r.ok) throw new Error(`Cannot load ${path}`);
      return r.json();
    }))
  );
  currentConfig = {preset, sources, questions, rules};
  $('areas').replaceChildren();
  for (const area of sources.reviewAreas) {
    const label=node('label',null,'checkline');
    const input=node('input'); input.type='checkbox'; input.value=area.id;
    input.checked=preset.defaultAreas.includes(area.id); input.name='review-area';
    label.append(input,node('span',area.title)); $('areas').append(label);
  }
  $('preset-help').textContent=`${preset.description} Pack status: ${preset.status}. Version: ${preset.version || 'unversioned'}.`;
}

async function init() {
  try {
    const [registry, meta] = await Promise.all([
      fetch('data/presets.json').then(r => {
        if(!r.ok) throw Error('Cannot load review pack registry');
        return r.json();
      }),
      fetch('data/app-meta.json').then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (meta && typeof meta.version === 'string') appMeta = meta;
    presetRegistry=registry.presets;
    for(const preset of presetRegistry){
      const opt=node('option',preset.title); opt.value=preset.id;
      $('preset').append(opt);
    }
    $('preset').value='general';
    await loadPreset('general');
    $('preset').addEventListener('change',async()=>{
      if(isBusy){$('preset').value=currentConfig.preset.id;updateMessage('Wait for the current request to finish before changing review packs.');return;}
      $('scan-button').disabled=true;
      try {await loadPreset($('preset').value);updateMessage(discovery?'Review pack changed. The inventory remains valid; analysis will use the new pack.':'Review pack changed. Discover a repository to use it.');}
      catch(err){updateMessage(`Could not load review pack: ${err.message}`);}
      finally{if(!isBusy)$('scan-button').disabled=false;}
    });
    const mcp = await registerWebMCP(()=>review,()=>presetRegistry,{onActivity:message=>{$('webmcp-activity').textContent=message;}});
    const toolInfo = mcp.toolInfo || [];
    $('webmcp-status-detail').textContent = mcp.available
      ? `Available — ${mcp.tools.length} read-only tools are registered. Ask your browser agent to use FASTER; it cannot approve findings or write to GitHub.`
      : `Unavailable — ${mcp.reason} The ordinary accessible UI remains fully functional.`;
    $('webmcp-status').textContent = mcp.available
      ? `Browser WebMCP available: ${mcp.tools.length} read-only tools.`
      : `WebMCP unavailable in this browser. Ordinary UI remains functional.`;
    $('webmcp-tools').replaceChildren(...toolInfo.map(tool=>{
      const item = node('li');
      item.append(node('strong', tool.name), node('span', ` — ${tool.description}`, 'help'));
      return item;
    }));
  } catch(err) { updateMessage(`Configuration failure: ${err.message}. Serve this directory over HTTP, not file://.`); return; }
  $('intake-form').addEventListener('submit', startDiscovery);
  $('cancel-button').addEventListener('click',()=>controller?.abort());
  $('cancel-selected').addEventListener('click',()=>controller?.abort());
  $('analyze-selected').addEventListener('click', analyzeSelected);
  $('use-type').addEventListener('click',()=>{
    if(!discovery?.suggestion)return;
    $('target-type').value=discovery.suggestion.type;
    $('use-type').hidden=true;
    $('inventory-status').textContent=`Applied suggested type "${discovery.suggestion.type}". Confirm or change it before analyzing.`;
    $('target-type').focus();
  });
  $('include-code').addEventListener('change',()=>{if(discovery)renderInventory(discovery);});
  $('target-type').addEventListener('change',()=>{if(discovery) $('use-type').hidden=!discovery.suggestion || discovery.suggestion.type==='other' || discovery.suggestion.type===$('target-type').value;});
  for(const id of ['area-filter','status-filter','question-filter']) $(id).addEventListener('input',renderQuestions);
  for(const id of ['repository','ref','scope-path']) $(id).addEventListener('input',()=>{
    if(!discovery)return;
    discovery=null;selectedDocuments.clear();review=null;
    $('inventory').hidden=true;$('results').hidden=true;updateAnalyzeButton();
    updateMessage('Repository or ref changed. Discover again.');
  });
  $('download-json').addEventListener('click',()=>{
    if(!review)return;
    syncResourceSnapshot();
    const text=JSON.stringify(review,null,2);
    recordResourceExport('json',text);
    blobDownload(`${fileBase()}.json`,text,'application/json');
  });
  $('download-md').addEventListener('click',()=>{
    if(!review)return;
    syncResourceSnapshot();
    const text=toMarkdown(review);
    recordResourceExport('markdown',text);
    blobDownload(`${fileBase()}.md`,text);
  });
  $('download-resource').addEventListener('click',downloadResourceEvidence);
  $('import-ai-usage').addEventListener('change',importAIUsageFile);
  $('import-codecarbon').addEventListener('change',importCodeCarbonFile);
  $('import-factors').addEventListener('change',importFactorDataset);
  $('review-timer-start').addEventListener('click',startReviewTiming);
  $('review-timer-finish').addEventListener('click',finishReviewTiming);
  $('copy-ai').addEventListener('click',async()=>{
    if(!review)return;
    try {
      const {prompt,data}=buildAIPrompt(review);
      recordPrompt('generated',prompt,data);
      await navigator.clipboard.writeText(prompt);
      recordPrompt('downloaded',prompt,data);
      $('ai-message').textContent='AI prompt copied. Prompt metadata was recorded locally.';
    }
    catch{$('ai-message').textContent='Clipboard unavailable. Use the Download AI evidence prompt button.';}
  });
  $('download-ai').addEventListener('click',()=>{
    if(!review)return;
    const {prompt,data}=buildAIPrompt(review);
    recordPrompt('generated',prompt,data);
    blobDownload(`${fileBase()}-ai-prompt.txt`,prompt);
    recordPrompt('downloaded',prompt,data);
  });
  $('import-ai').addEventListener('click',importAISuggestions);
  $('load-review').addEventListener('change',loadSavedReview);
  $('copy-webmcp-prompt').addEventListener('click',async()=>{
    try {await navigator.clipboard.writeText($('webmcp-example').textContent);$('webmcp-activity').textContent='Example agent prompt copied.';}
    catch {$('webmcp-activity').textContent='Clipboard unavailable. Select and copy the example prompt manually.';}
  });
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateAnalyzeButton() {
  const button = $('analyze-selected');
  if (!button) return;
  button.disabled = isBusy || !selectedDocuments.size;
  const help = $('document-help');
  const total = discovery?.inventory.counts.documents || 0;
  if (help) help.textContent = `Select up to 16 documents to search. ${selectedDocuments.size} selected.${total > 100 ? ` Showing the top 100 of ${total} candidates.` : ''}`;
}

function updateCoverage() {
  if (!discovery) return;
  const counts = discovery.inventory.counts;
  const code = $('include-code').checked ? discovery.inventory.defaultCodePaths.length : 0;
  const stats = [
    ['Discovered files', counts.discovered],
    ['Documents', counts.documents],
    ['Selected', selectedDocuments.size],
    ['Code sample', code],
    ['Skipped', counts.skippedLarge + counts.skippedUnsupported + counts.skippedEmpty]
  ];
  $('coverage').replaceChildren(...stats.map(([label, value]) => {
    const box = node('div', null, 'stat');
    box.append(node('strong', value), node('span', label));
    return box;
  }));
}

function renderInventory(result, focus = false) {
  discovery = result;
  $('inventory').hidden = false;
  const repo = result.repo;
  const meta = [];
  if (repo.description) meta.push(repo.description);
  meta.push(`Default branch: ${repo.defaultBranch}`);
  meta.push(`Commit: ${result.sha}`);
  meta.push(`License: ${repo.license || 'not detected'}`);
  if (repo.language) meta.push(`Language: ${repo.language}`);
  if (repo.topics?.length) meta.push(`Topics: ${repo.topics.join(', ')}`);
  if (repo.archived) meta.push('Archived repository');
  if (result.scopePath) meta.push(`Scope: ${result.scopePath}`);
  if (result.rateLimit) meta.push(`GitHub API remaining: ${result.rateLimit.remaining}/${result.rateLimit.limit}`);
  $('repo-meta').textContent = meta.join(' · ');
  $('repo-homepage').replaceChildren();
  if (repo.homepage) $('repo-homepage').append(node('span', 'Published/homepage: '), makeLink(repo.homepage, repo.homepage));

  const suggestion = result.suggestion;
  $('type-suggestion').textContent = suggestion ? `Suggested project type: ${suggestion.type} (not confirmed). ${suggestion.reasons.join('; ')}.` : '';
  $('use-type').hidden = !suggestion || suggestion.type === 'other' || suggestion.type === $('target-type').value;
  $('use-type').dataset.type = suggestion?.type || '';

  const list = $('document-list');
  list.replaceChildren();
  for (const doc of result.inventory.documents) {
    const label = node('label', null, 'checkline inventory-item');
    const input = node('input');
    input.type = 'checkbox'; input.value = doc.path; input.checked = selectedDocuments.has(doc.path);
    input.addEventListener('change', () => {
      if (input.checked && selectedDocuments.size >= 16) {
        input.checked = false;
        $('inventory-status').textContent = 'Select at most 16 documents.';
        return;
      }
      if (input.checked) selectedDocuments.add(doc.path); else selectedDocuments.delete(doc.path);
      updateCoverage(); updateAnalyzeButton();
    });
    label.append(input, node('span', `${doc.path} (${formatBytes(doc.size)}; ${doc.reason})`));
    list.append(label);
  }
  if (!result.inventory.documents.length) {
    list.append(node('p', 'No reviewable documents were found. Add a priority document path and discover again.', 'help'));
  }

  const code = result.inventory.code;
  $('code-options').hidden = !code.length || !$('include-code').checked;
  $('code-help').textContent = code.length ? `Up to ${Math.min(4, code.length)} code files will be included automatically: ${code.slice(0, 4).map(file => file.path).join(', ')}.` : '';

  const counts = result.inventory.counts;
  const skipped = [];
  if (counts.skippedLarge) skipped.push(`${counts.skippedLarge} file(s) over 140 KB were not indexed.`);
  if (counts.skippedUnsupported) skipped.push(`${counts.skippedUnsupported} unsupported file type(s) were ignored.`);
  if (counts.skippedEmpty) skipped.push(`${counts.skippedEmpty} empty file(s) were ignored.`);
  if (result.inventory.skippedLarge.length) skipped.push(`Examples of oversized files: ${result.inventory.skippedLarge.join(', ')}.`);
  if (result.rateLimit && result.rateLimit.remaining < 5) skipped.push(`Low GitHub API budget: ${result.rateLimit.remaining}/${result.rateLimit.limit} remaining.`);
  skipped.push(...result.warnings);
  $('skipped-list').replaceChildren(...skipped.map(text => node('li', text)));
  $('skipped-details').hidden = !skipped.length;

  $('inventory-status').textContent = result.inventory.documents.length
    ? 'Select up to 16 documents, then analyze. No conformance finding is made automatically.'
    : 'No reviewable documents were found. Add a priority document path and discover again.';
  updateCoverage(); updateAnalyzeButton();
  if (focus) $('inventory-heading').focus();
}

async function startDiscovery(ev) {
  ev.preventDefault();
  if (!currentConfig || isBusy) return;
  const areas = [...document.querySelectorAll('input[name="review-area"]:checked')].map(input => input.value);
  if (!areas.length) { updateMessage('Select at least one review area.'); return; }
  discovery = null; selectedDocuments.clear(); review = null; telemetry = null; factorDataset = null; factorName = '';
  $('inventory').hidden = true; $('results').hidden = true; updateAnalyzeButton();
  controller = new AbortController(); setBusy(true);
  pendingTelemetry = createTelemetry({app:appMeta, method:'deterministic-faster'});
  try {
    const requestedDocument = $('document-path').value.trim();
    const scopePath = $('scope-path').value.trim().replace(/\/+$/, '');
    const result = await discoverRepository($('repository').value, $('ref').value, {
      includeCode: $('include-code').checked,
      preferredDocumentPath: requestedDocument,
      scopePath,
      signal: controller.signal,
      onProgress: updateMessage,
      telemetry: pendingTelemetry
    });
    selectedDocuments = new Set(result.inventory.defaultDocumentPaths);
    review = null;
    $('results').hidden = true;
    renderInventory(result, true);
    updateMessage(result.inventory.documents.length ? `Discovered ${result.inventory.counts.documents} document candidate(s) and ${result.inventory.counts.code} code file(s) at ${result.sha}. Select targets, then analyze.` : 'No reviewable documents were found. Add a priority document path and discover again.');
  } catch (err) {
    pendingTelemetry = null;
    updateMessage(err.name === 'AbortError' ? 'Discovery cancelled.' : `Discovery failed: ${err.message}`);
  } finally { setBusy(false); controller = null; }
}

async function analyzeSelected() {
  if (!currentConfig || !discovery || isBusy) return;
  if (!selectedDocuments.size) { updateMessage('Select at least one document.'); return; }
  const areas = [...document.querySelectorAll('input[name="review-area"]:checked')].map(input => input.value);
  if (!areas.length) { updateMessage('Select at least one review area.'); return; }
  const paths = [...selectedDocuments];
  if ($('include-code').checked) paths.push(...discovery.inventory.defaultCodePaths);
  const uniquePaths = [...new Set(paths)].slice(0, 20);
  controller = new AbortController(); setBusy(true);
  telemetry = pendingTelemetry || createTelemetry({app:appMeta, method:'deterministic-faster'});
  try {
    const sources = await fetchRepositorySources({
      repo: discovery.repo, sha: discovery.sha, tree: discovery.tree, paths: uniquePaths,
      signal: controller.signal, onProgress: updateMessage, telemetry
    });
    if (!hasReviewableDocuments(sources.files)) {
      updateMessage('The selected sources contained no reviewable documents. Select another document and try again.');
      return;
    }
    const relevant = currentConfig.questions.questions.filter(question => areas.includes(question.area));
    const evidence = findEvidence({files:sources.files, issues:sources.issues, rules:currentConfig.rules.rules, questions:relevant, repoUrl:discovery.repo.url, sha:discovery.sha, retrievedAt:sources.retrievedAt, telemetry});
    const publishedLinks = extractPublishedLinks(sources.files);
    const inventory = {...discovery.inventory.counts, selectedDocuments:selectedDocuments.size, selectedCode:$('include-code').checked ? discovery.inventory.defaultCodePaths.length : 0, selectedPaths:uniquePaths};
    review = newReview({
      repo: discovery.repo, sha: discovery.sha, selectedAreas: areas, questions: relevant, evidence,
      sourceConfig: currentConfig.sources, fileSummary: sources.files.map(file => file.path),
      issueSummary: sources.issues.map(issue => `${issue.kind === 'pull-request-discussion' ? 'PR' : 'Issue'} #${issue.number} (${issue.kind === 'pull-request-discussion' ? (issue.merged ? 'merged' : issue.state || 'unknown') : (issue.state || 'unknown')})`),
      warnings: [...discovery.warnings, ...sources.warnings], preset: currentConfig.preset,
      context: {targetType: $('target-type').value, reviewPurpose: $('review-purpose').value.trim(), requestedDocument: $('document-path').value.trim(), scopePath: $('scope-path').value.trim().replace(/\/+$/, ''), reviewer: $('reviewer-name').value.trim()},
      retrievedAt: sources.retrievedAt, inventory, publishedLinks, app: appMeta, method: 'deterministic-faster',
      reviewExecutionId: telemetry.reviewExecutionId
    });
    try {
      telemetry.attachReview(review);
      review.resource = telemetry.snapshot();
    } catch { review.resource = null; }
    pendingTelemetry = null;
    $('inventory-status').textContent='Analysis complete for the selected documents. Review the evidence below.';
    showReview();
    updateMessage(`Analyzed ${sources.files.length} source files and ${sources.issues.length} issue/PR discussions. No conformance findings were made automatically.`);
  } catch (err) {
    updateMessage(err.name === 'AbortError' ? 'Analysis cancelled.' : `Analysis failed: ${err.message}`);
  } finally { setBusy(false); controller = null; }
}

function showReview() {
  if(!review)return;
  $('results').hidden=false;
  $('repo-summary').replaceChildren(makeLink(review.repository.url,review.repository.url));
  const packVersion=review.preset?.version&&review.preset.version!=='unversioned'?` (v${review.preset.version})`:'';
  $('snapshot-label').textContent=`Review pack: ${review.preset?.title || 'Legacy starter'}${packVersion}. Target: ${review.context?.targetType || 'unspecified'}. Pinned commit: ${review.commitSha}. Generated: ${review.generatedAt}. Status: draft, not a conformance determination.`;
  const published=review.publishedLinks||[];
  $('published-details').hidden=!published.length;
  $('published-links').replaceChildren(...published.map(link=>{const li=node('li');li.append(makeLink(link.url,link.url),node('span',` (${link.label}; ${link.source}${link.line?`:${link.line}`:''})`,'meta'));return li;}));
  $('area-filter').replaceChildren(node('option','All selected areas'));
  $('area-filter').firstChild.value='all';
  for(const area of review.questionnaireSources){const opt=node('option',area.title);opt.value=area.id;$('area-filter').append(opt);}
  $('status-filter').value='all';$('question-filter').value='';
  $('ai-json').value='';$('ai-message').textContent='';
  $('limitations').replaceChildren(...(review.scope?.warnings || []).map(w=>node('li',w)));
  updateCounts();renderQuestions();renderResourcePanel(review);renderReviewTiming();
  $('results-heading').focus();
}

function renderReviewTiming() {
  const status = $('review-timer-status');
  const start = $('review-timer-start');
  const finish = $('review-timer-finish');
  if (!status || !start || !finish) return;
  const timing = review?.humanReview;
  if (!timing || (!timing.startedAt && timing.durationMs == null)) {
    status.textContent = 'Review timing not started.';
    start.disabled = false;
    finish.disabled = true;
    return;
  }
  if (timing.startedAt && !timing.finishedAt) {
    status.textContent = `Timing started ${new Date(timing.startedAt).toLocaleString()}; in progress.`;
    start.disabled = true;
    finish.disabled = false;
    return;
  }
  const seconds = timing.durationMs != null ? (timing.durationMs / 1000).toFixed(1) : null;
  status.textContent = seconds
    ? `Recorded ${seconds} s wall-clock${timing.finishedAt ? ` (finished ${new Date(timing.finishedAt).toLocaleString()})` : ''}.`
    : 'Review timing finished, but no duration was recorded.';
  start.disabled = false;
  finish.disabled = true;
}

function startReviewTiming() {
  if (!review) return;
  review.humanReview = {
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    basis: 'wall-clock-session'
  };
  renderReviewTiming();
}

function finishReviewTiming() {
  if (!review?.humanReview?.startedAt) return;
  const started = Date.parse(review.humanReview.startedAt);
  if (!Number.isFinite(started)) { $('review-timer-status').textContent = 'Review timing start is invalid.'; return; }
  const finished = new Date();
  review.humanReview = {
    ...review.humanReview,
    finishedAt: finished.toISOString(),
    durationMs: Math.max(0, finished.getTime() - started),
    basis: 'wall-clock-session'
  };
  renderReviewTiming();
}

function ensureReviewIdentity(target) {
  if (!target) return;
  if (!target.reviewExecutionId && target.resource?.review_execution_id) target.reviewExecutionId = target.resource.review_execution_id;
  if (!target.reviewExecutionId) {
    target.reviewExecutionId = createExecutionId();
    target.identityBackfilled = true;
  }
  if (!target.reviewId) {
    try {
      target.reviewId = reviewIdFor(canonicalReviewProvenance({
        repository: target.repository?.url || target.repository,
        commitSha: target.commitSha,
        app: target.app || appMeta,
        preset: target.preset,
        selectedAreas: target.selectedAreas,
        questionIds: (target.questions || []).map(question => question.id),
        fileSummary: Array.isArray(target.scope?.filesInspected) ? target.scope.filesInspected : [],
        scopePath: target.context?.scopePath,
        method: target.method || 'deterministic-faster'
      }));
    } catch { /* identity is helpful, not required for legacy reviews */ }
  }
  if (!Number.isInteger(target.reviewRevision)) target.reviewRevision = 0;
  if (!target.app) target.app = appMeta;
  if (!target.method) target.method = 'deterministic-faster';
}

function hydrateTelemetry(target) {
  ensureReviewIdentity(target);
  telemetry = createTelemetry({
    reviewId: target.reviewId || null,
    reviewExecutionId: target.reviewExecutionId,
    method: target.method || 'deterministic-faster',
    app: target.app || appMeta,
    events: target.resource?.events || []
  });
}

function syncResourceSnapshot() {
  if (!review) return;
  ensureReviewIdentity(review);
  if (!telemetry) hydrateTelemetry(review);
  const previousEstimate = review.resource?.estimate || null;
  try {
    review.resource = telemetry.snapshot();
    if (previousEstimate) review.resource.estimate = previousEstimate;
  } catch {
    if (!review.resource) review.resource = { schema_version:'1.0.0', review_id:review.reviewId || null, review_execution_id:review.reviewExecutionId || null, summary:{}, events:[], quality:{completeness:'unavailable', missing:[], notes:['Resource telemetry could not be snapshotted.']} };
  }
  renderResourcePanel(review);
}

function formatResourceNumber(value, digits = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'Unavailable';
}

function resourceValue(value) {
  if (value === null || value === undefined) return 'Unavailable';
  return String(value);
}

function renderResourcePanel(target) {
  if (!target) return;
  const panel = $('resource-panel'); if (!panel) return;
  panel.hidden = false;
  const resource = target.resource;
  const list = $('resource-summary');
  list.replaceChildren();
  const verified = (target.questions || []).filter(question => question.reviewState === 'human-reviewed').length;
  const rows = [];
  const add = (term, value) => rows.push([term, resourceValue(value)]);
  add('Review execution ID', target.reviewExecutionId || 'Not recorded');
  add('Review ID', target.reviewId || 'Not recorded');
  add('Review method', target.method || 'Not recorded');
  add('Application', `${target.app?.version || 'unknown'} (${target.app?.revision || 'revision not recorded'})`);
  add('Human-verified decisions', String(verified));
  if (!resource) {
    add('Resource evidence', 'Not recorded for this review');
  } else {
    const summary = resource.summary || {};
    const github = summary.github || {};
    const evidence = summary.evidence || {};
    const webmcp = summary.webmcp || {};
    const prompts = summary.prompts || {};
    const ai = summary.ai || {};
    const local = summary.local || {};
    const retrieval = summary.retrieval || {};
    const exports = summary.exports || {};
    const tokens = ai.token_sums || {};
    add('GitHub API requests', typeof github.requests === 'number' ? String(github.requests) : 'Unavailable');
    add('GitHub cache hits / misses', `${github.cache_hits || 0} / ${github.cache_misses || 0}`);
    add('Documents processed', typeof evidence.documents === 'number' ? String(evidence.documents) : 'Unavailable');
    add('Evidence candidates', typeof evidence.candidates === 'number' ? String(evidence.candidates) : 'Unavailable');
    add('Documents discovered / retrieved / skipped', `${retrieval.documents_discovered || 0} / ${retrieval.documents_retrieved || 0} / ${retrieval.documents_skipped || 0}`);
    add('Issues / PRs retrieved', `${retrieval.issues_retrieved || 0} / ${retrieval.pull_requests_retrieved || 0}`);
    add('Evidence processing duration', typeof evidence.duration_ms === 'number' ? `${evidence.duration_ms.toFixed(1)} ms (wall clock)` : 'Unavailable');
    add('Exports (JSON / Markdown / resource)', `${exports.json || 0} / ${exports.markdown || 0} / ${exports.resource || 0}; ${formatResourceNumber(exports.bytes)} bytes`);
    add('WebMCP invocations / repeated reads', `${webmcp.invocations || 0} / ${webmcp.repeated_reads || 0}`);
    add('AI prompts generated / downloaded', `${prompts.generated || 0} / ${prompts.downloaded || 0}`);
    add('Imported AI usage records', typeof ai.events === 'number' ? String(ai.events) : 'Unavailable');
    add('Uncached input tokens', formatResourceNumber(tokens.uncached_input));
    add('Cache-creation tokens', formatResourceNumber(tokens.cache_creation));
    add('Cache-read tokens', formatResourceNumber(tokens.cache_read));
    add('Output tokens', formatResourceNumber(tokens.output));
    add('Reasoning tokens', formatResourceNumber(tokens.reasoning));
    if (resource.estimate?.energy_wh?.mean != null) {
      const coverage = resource.estimate.coverage?.coverage;
      const estimatePartial = resource.estimate.status !== 'estimated';
      add('Remote inference energy', `${formatResourceNumber(resource.estimate.energy_wh.mean, 3)} Wh (${resource.estimate.method || 'method not recorded'}${coverage != null ? `; coverage ${Math.round(coverage * 100)}%` : ''})`);
      if (verified > 0) add('Energy per verified decision', `${formatResourceNumber(resource.estimate.energy_wh.mean / verified, 3)} Wh${estimatePartial || (coverage != null && coverage < 1) ? ' (partial estimate)' : ''}`);
    } else {
      add('Remote inference energy', 'Unavailable or not estimated');
    }
    if (resource.estimate) {
      const dataset = resource.estimate.dataset || {};
      add('Factor dataset', `${dataset.methodology?.name || dataset.methodology?.engine || 'imported'} ${dataset.schema_version || ''}${dataset.license ? ` (${dataset.license})` : ''}${dataset.checksum ? `; checksum ${String(dataset.checksum).slice(0, 12)}…` : ''}${factorName ? ` — ${factorName}` : ''}`.trim());
      add('Estimation status', resource.estimate.status || 'unknown');
    }
    add('Local CodeCarbon energy', typeof local.energy_wh === 'number' ? `${formatResourceNumber(local.energy_wh, 3)} Wh` : 'Unavailable');
    add('Local operational emissions', typeof local.carbon_gco2e === 'number' ? `${formatResourceNumber(local.carbon_gco2e, 3)} gCO2e` : 'Unavailable');
    add('Local measurement boundary', Object.keys(local.boundaries || {}).join(', ') || 'Not recorded');
    add('Collection completeness', resource.quality?.completeness || 'Unknown');
    if (ai.events) add('Token category coverage', ai.tokens_complete ? 'Complete for all counted records' : 'Partial; missing categories are not shown as zero');
  }
  const dl = node('dl', null, 'resource-grid');
  for (const [term, value] of rows) {
    const dt = node('dt', term);
    const dd = node('dd', value);
    dl.append(dt, dd);
  }
  list.append(dl);
  const limitations = [];
  if (resource) {
    limitations.push(...(resource.quality?.notes || []));
    if (resource.estimate?.coverage?.coverage != null && resource.estimate.coverage.coverage < 1) {
      limitations.push(`The energy estimate covers ${Math.round(resource.estimate.coverage.coverage * 100)}% of counted AI records; it is not a review total.`);
    }
    if (resource.estimate?.reason) limitations.push(resource.estimate.reason);
    if (!(resource.summary?.ai?.events)) limitations.push('No imported AI provider usage is bound to this execution.');
    if (typeof resource.summary?.local?.energy_wh !== 'number') limitations.push('No local CodeCarbon measurement is bound to this execution.');
  } else {
    limitations.push('This review was created before resource instrumentation, or resource evidence has not been generated.');
    limitations.push('Counters and wall-clock durations are observations, not CPU time or energy measurements.');
  }
  limitations.push('Resource evidence is metadata only and cannot change a review decision.');
  $('resource-limitations').replaceChildren(...limitations.map(text => node('li', text)));
}

function recordResourceExport(format, text) {
  if (!review) return;
  ensureReviewIdentity(review);
  if (!telemetry) hydrateTelemetry(review);
  try { telemetry.recordExport({format, bytes:byteLength(text)}); } catch { /* export telemetry must not block */ }
  syncResourceSnapshot();
}

function recordPrompt(action, prompt, data) {
  if (!review) return;
  ensureReviewIdentity(review);
  if (!telemetry) hydrateTelemetry(review);
  try {
    const event = createPromptEvent({review, prompt, data, action, intendedMethod:'prompt-based-ai'});
    telemetry.recordPrompt(event);
  } catch (err) {
    $('resource-status').textContent = `Prompt metadata could not be recorded: ${err.message}`;
    return;
  }
  syncResourceSnapshot();
}

function downloadResourceEvidence() {
  if (!review) return;
  syncResourceSnapshot();
  if (!review.resource) { $('resource-status').textContent = 'No resource evidence is available.'; return; }
  const payload = toResourceEvidenceExport(review.resource, review);
  const text = JSON.stringify(payload, null, 2);
  recordResourceExport('resource', text);
  blobDownload(`${fileBase()}-resource-evidence.json`, text, 'application/json');
  $('resource-status').textContent = 'Sanitized resource evidence downloaded. It contains metadata only.';
}

async function importAIUsageFile(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    if (!review) throw new Error('Analyze or open a review first.');
    if (file.size > 1_000_000) throw new Error('File too large (maximum 1 MB).');
    ensureReviewIdentity(review);
    if (!telemetry) hydrateTelemetry(review);
    const parsed = JSON.parse(await file.text());
    const records = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : null;
    if (!records) throw new Error('Expected a JSON array or an object with a records array.');
    if (records.length > 200) throw new Error('At most 200 AI usage records may be imported at once.');
    const events = records.map(record => {
      if (record?.review_execution_id && record.review_execution_id !== review.reviewExecutionId) {
        throw new Error('A record is bound to a different review execution.');
      }
      return normalizeAIUsage(record, {reviewExecutionId: review.reviewExecutionId, reviewId: review.reviewId});
    });
    const deduped = dedupeResourceEvents(events);
    const existing = telemetry.events;
    const existingIds = new Set(existing.map(event => event.event_id));
    const added = deduped.events.filter(event => !existingIds.has(event.event_id)).length;
    const nonAI = existing.filter(event => event.event_type !== 'ai-usage');
    const reconciled = reconcileAIUsage([...existing.filter(event => event.event_type === 'ai-usage'), ...deduped.events]);
    telemetry = createTelemetry({
      reviewId: review.reviewId, reviewExecutionId: review.reviewExecutionId,
      method: review.method, app: review.app, events: [...nonAI, ...reconciled]
    });
    syncResourceSnapshot();
    $('resource-status').textContent = `Imported ${added} AI usage record(s); ${deduped.duplicates.length} duplicate(s) skipped. Nothing was approved or changed.`;
    if (factorDataset) estimateResourceUsage();
    else if (review.resource) { review.resource.estimate = null; renderResourcePanel(review); }
  } catch (err) {
    $('resource-status').textContent = `AI usage import rejected: ${err.message}`;
  } finally { ev.target.value = ''; }
}

async function importCodeCarbonFile(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    if (!review) throw new Error('Analyze or open a review first.');
    if (file.size > 2_000_000) throw new Error('File too large (maximum 2 MB).');
    ensureReviewIdentity(review);
    if (!telemetry) hydrateTelemetry(review);
    const result = normalizeCodeCarbonRows(await file.text(), {reviewExecutionId: review.reviewExecutionId, reviewId: review.reviewId});
    if (!result.events.length) throw new Error(result.warnings[0] || 'No usable CodeCarbon rows were found.');
    const existing = telemetry.events.filter(event => event.event_type === 'codecarbon-measurement');
    const overlap = assertNonOverlappingMeasurements([...existing, ...result.events]);
    if (!overlap.ok) throw new Error(overlap.reason);
    let added = 0;
    for (const event of result.events) if (telemetry.addEvent(event)) added++;
    syncResourceSnapshot();
    $('resource-status').textContent = `Imported ${added} CodeCarbon measurement(s). ${result.warnings.slice(0, 2).join(' ')}`.trim();
  } catch (err) {
    $('resource-status').textContent = `CodeCarbon import rejected: ${err.message}`;
  } finally { ev.target.value = ''; }
}

function estimateResourceUsage() {
  if (!review?.resource || !factorDataset) return;
  const events = (review.resource.events || []).filter(event => event.event_type === 'ai-usage');
  if (!events.length) {
    $('resource-status').textContent = 'Import AI usage records before estimating energy.';
    return;
  }
  try {
    const estimate = estimateAIEnergy({
      dataset: factorDataset,
      events,
      license: factorDataset.license || factorDataset.methodology?.license || null
    });
    review.resource.estimate = estimate;
    renderResourcePanel(review);
    const mean = estimate.energy_wh?.mean;
    if (typeof mean === 'number' && Number.isFinite(mean)) {
      const coverage = estimate.coverage?.coverage;
      const partial = estimate.status && estimate.status !== 'estimated' ? ' — partial estimate' : '';
      $('resource-status').textContent = `Estimated ${mean.toFixed(3)} Wh with ${estimate.method}${coverage != null ? ` (coverage ${Math.round(coverage * 100)}%)` : ''}${partial}. This is an estimate, not a measurement.`;
    } else {
      $('resource-status').textContent = `No energy estimate: ${estimate.reason || 'the usage scope or model is unsupported.'}`;
    }
  } catch (err) {
    $('resource-status').textContent = `Energy estimation rejected: ${err.message}`;
  }
}

async function importFactorDataset(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    if (!review) throw new Error('Analyze or open a review first.');
    if (file.size > 2_000_000) throw new Error('File too large (maximum 2 MB).');
    const text = await file.text();
    const parsed = JSON.parse(text);
    const dataset = parsed.dataset || parsed;
    const isTokenIntensity = dataset.kind === 'token-intensity';
    const validation = isTokenIntensity
      ? validateTokenIntensityDataset(dataset, {rawText:text})
      : validateCleerDataset(dataset, {rawText:text, license:parsed.license || parsed.meta?.license?.data || null});
    if (!validation.ok) throw new Error(validation.errors[0] || 'Dataset did not validate.');
    factorDataset = dataset;
    factorName = file.name;
    estimateResourceUsage();
    if (!review.resource?.estimate?.energy_wh?.mean) {
      $('resource-status').textContent += ' The factor dataset is bound only to this session and is not uploaded or stored in the review.';
    }
  } catch (err) {
    $('resource-status').textContent = `Factor dataset rejected: ${err.message}`;
  } finally { ev.target.value = ''; }
}

function updateCounts() {
  if(!review)return;
  const stats=[
    ['Questions',review.questions.length],
    ['Evidence candidates',review.questions.reduce((n,q)=>n+q.evidence.length,0)],
    ['Human reviewed',review.questions.filter(q=>q.reviewState==='human-reviewed').length],
    ['Unresolved',review.questions.filter(q=>q.answer==='needs-investigation').length]
  ];
  $('counts').replaceChildren(...stats.map(([label,n])=>{const box=node('div',null,'stat');box.append(node('strong',n),node('span',label));return box;}));
  if (review?.resource && $('resource-panel')) renderResourcePanel(review);
}

function renderQuestions() {
  if(!review)return;
  const area=$('area-filter').value,status=$('status-filter').value,needle=$('question-filter').value.toLowerCase().trim();
  const filtered=review.questions.filter(q=>(area==='all'||q.area===area)&&(status==='all'||q.answer===status)&&(`${q.id} ${q.prompt} ${q.area}`).toLowerCase().includes(needle));
  $('questions').replaceChildren();
  if(!filtered.length){$('questions').append(node('p','No questions match this filter.'));return;}
  for(const q of filtered) $('questions').append(renderQuestion(q));
}

function decisionLabel(q) {
  if (q.reviewState !== 'human-reviewed' && !q.reviewedAt) return '';
  const parts = [];
  if (q.reviewedAt) {
    const date = new Date(q.reviewedAt);
    parts.push(`recorded ${Number.isNaN(date.getTime()) ? q.reviewedAt : date.toLocaleString()}`);
  } else parts.push('time not recorded');
  if (q.reviewer) parts.push(`by ${q.reviewer}`);
  if (q.decisionOrigin === 'ai-accepted') parts.push('AI suggestion accepted by reviewer');
  return `Human decision ${parts.join('; ')}.`;
}

function renderQuestion(q) {
  const article=node('article',null,'question');article.id=`question-${q.id}`;
  const top=node('div',null,'question-top');top.append(node('span',`${q.id} | ${q.area}`,'meta'),node('span',q.reviewState==='human-reviewed'?'Human reviewed':'Not yet reviewed','badge-text'));
  article.append(top,node('h3',q.prompt),node('p',q.why,'help'));
  const details=node('details');const summary=node('summary',`Evidence candidates (${q.evidence.length})`);details.append(summary);
  if(!q.evidence.length)details.append(node('p','No matching evidence in sampled files or issues. This is not proof of absence.','help'));
  else {
    const list=node('ol',null,'evidence');
    for(const ev of q.evidence){
      const li=node('li');li.append(makeLink(ev.url,`${ev.id}: ${ev.source}${ev.line?` line ${ev.line}`:''}`),node('p',ev.snippet,'snippet'),node('span',`${ev.evidenceType}; ${ev.sourceAuthority || 'unclassified'}; ${ev.strength}; matched: ${ev.matchedTerms.join(', ')}${ev.section?`; section: ${ev.section}`:''}${ev.negated?' ; possible negation (verify context)':''}${ev.normativeHint?'; possible normative language':''}${ev.contradictionHint?'; possible conflicting candidates':''}${ev.duplicateSources?.length?`; also in ${ev.duplicateSources.length} other source(s)`:''}${ev.labels?.length?`; labels: ${ev.labels.join(', ')}`:''}${ev.createdAt?`; created ${String(ev.createdAt).slice(0,10)}`:''}`,'meta'));list.append(li);
    }
    details.append(list);
  }
  article.append(details);
  if(q.aiProposal){
    const binding=q.aiProposal.importedFor;
    const mismatch=Boolean(binding)&&(binding.repository!==review.repository.url||binding.commitSha!==review.commitSha||(binding.presetId||null)!==(review.preset?.id||null)||(binding.presetVersion||null)!==(review.preset?.version||null));
    const proposal=node('section',null,'ai-proposal');proposal.append(node('strong',`Unapproved AI suggestion: ${statusLabel(q.aiProposal.suggestedAnswer)}`),node('p',q.aiProposal.explanation),node('p',`Cites: ${q.aiProposal.evidenceIds.join(', ') || 'none'}`,'meta'));
    if(mismatch)proposal.append(node('p','This suggestion is bound to a different repository, commit or pack version. It cannot be applied here.','help'));
    const approve=node('button','Apply suggestion as human decision','secondary');approve.type='button';approve.disabled=mismatch;approve.addEventListener('click',()=>{
      if(mismatch){$('ai-message').textContent='Suggestion belongs to a different review; not applied.';return;}
      const current=review.questions.find(x=>x.id===q.id)||q;
      const answer=q.aiProposal.suggestedAnswer;const why=`Reviewer accepted AI proposal: ${q.aiProposal.explanation}`;
      const next={...applyReviewerDecision(current,answer,why,{reviewer:review.context?.reviewer||'',origin:'ai-accepted'}),aiProposal:null};
      review.questions=review.questions.map(x=>x.id===q.id?next:x);
      review.reviewRevision = (review.reviewRevision || 0) + 1;
      updateCounts();updateQuestionCard(next);proposal.remove();
      $('ai-message').textContent='Suggestion applied as a human decision; the rationale records the AI origin.';
      document.getElementById(`answer-${q.id}`)?.focus();
    });proposal.append(approve);article.append(proposal);
  }
  const edit=node('div',null,'review-inputs');
  const selHolder=node('div');const label=node('label','Review answer');const select=node('select');label.htmlFor=`answer-${q.id}`;select.id=label.htmlFor;
  for(const value of ['needs-investigation','met','not-met','not-applicable']){const option=node('option',statusLabel(value));option.value=value;select.append(option);}select.value=q.answer;
  select.addEventListener('change',()=>{const current=review.questions.find(x=>x.id===q.id)||q;replaceQuestion(q.id,applyReviewerDecision(current,select.value,current.reviewerRationale,{reviewer:review.context?.reviewer||'',origin:'human'}));});
  selHolder.append(label,select);
  const whyHolder=node('div');const rationaleLabel=node('label','Reviewer rationale / outstanding question');const rationale=node('textarea');rationale.id=`why-${q.id}`;rationale.rows=3;rationale.value=q.reviewerRationale;rationaleLabel.htmlFor=rationale.id;rationale.addEventListener('change',()=>{const current=review.questions.find(x=>x.id===q.id)||q;replaceQuestion(q.id,applyReviewerDecision(current,current.answer,rationale.value,{reviewer:review.context?.reviewer||'',origin:'human'}));});whyHolder.append(rationaleLabel,rationale);
  edit.append(selHolder,whyHolder);article.append(edit);
  const decision=node('p',decisionLabel(q),'meta');decision.id=`decision-${q.id}`;decision.hidden=!decisionLabel(q);article.append(decision);
  return article;
}
function updateQuestionCard(q){
  const article=document.getElementById(`question-${q.id}`);
  if(!article)return;
  const badge=article.querySelector('.badge-text');
  if(badge)badge.textContent=q.reviewState==='human-reviewed'?'Human reviewed':'Not yet reviewed';
  const select=document.getElementById(`answer-${q.id}`);
  if(select)select.value=q.answer;
  const rationale=document.getElementById(`why-${q.id}`);
  if(rationale&&document.activeElement!==rationale)rationale.value=q.reviewerRationale;
  const decision=document.getElementById(`decision-${q.id}`);
  if(decision){const text=decisionLabel(q);decision.textContent=text;decision.hidden=!text;}
}
function replaceQuestion(id,next){
  review.questions=review.questions.map(q=>q.id===id?next:q);
  review.reviewRevision = (review.reviewRevision || 0) + 1;
  updateCounts();updateQuestionCard(next);
  const status=$('status-filter').value;
  if(status!=='all'&&next.answer!==status){
    const activeId=document.activeElement?.id;
    renderQuestions();
    const target=activeId?document.getElementById(activeId):null;
    (target||$('status-filter')).focus();
  }
}
function importAISuggestions(){
  try {
    if(!review)throw Error('Analyze a repository first.');
    const text=$('ai-json').value;
    if(text.length>150000)throw Error('AI proposal input exceeds 150 KB.');
    const proposals=validateAIProposals(JSON.parse(text),review);
    const importedFor={repository:review.repository.url,commitSha:review.commitSha,presetId:review.preset?.id||null,presetVersion:review.preset?.version||null};
    const byId=new Map(proposals.map(p=>[p.questionId,{...p,importedFor}]));
    review.questions=review.questions.map(q=>byId.has(q.id)?{...q,aiProposal:byId.get(q.id)}:q);
    review.reviewRevision = (review.reviewRevision || 0) + 1;
    renderQuestions();$('ai-message').textContent=`Imported ${proposals.length} unapproved suggestions. Nothing was marked reviewed.`;
  }catch(err){$('ai-message').textContent=`Import rejected: ${err.message}`;}
}
async function loadSavedReview(ev){
  try{
    const file=ev.target.files?.[0];if(!file)return;if(file.size>2500000)throw Error('File too large (maximum 2.5 MB).');
    const candidate=validateSavedReview(JSON.parse(await file.text()));
    for(const q of candidate.questions){
      if(q.aiProposal&&!q.aiProposal.importedFor)q.aiProposal.importedFor={repository:candidate.repository.url,commitSha:candidate.commitSha,presetId:candidate.preset?.id||null,presetVersion:candidate.preset?.version||null};
    }
    discovery=null;$('inventory').hidden=true;review=candidate;
    ensureReviewIdentity(review);
    hydrateTelemetry(review);
    showReview();
    updateMessage('Saved review opened locally; no network request made.');
    if (review.identityBackfilled) $('resource-status').textContent = 'A local execution identifier was backfilled for this legacy review. It is not the original execution identifier.';
  }catch(err){updateMessage(`Could not open review: ${err.message}`);}finally{ev.target.value='';}
}
init();
