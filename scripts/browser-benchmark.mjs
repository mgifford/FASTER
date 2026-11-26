#!/usr/bin/env node
/**
 * Controlled browser review benchmark for FASTER.
 *
 * Offline mode serves recorded GitHub API fixtures and makes no repository
 * network request. It measures browser startup, warm page load and the review
 * workflow with wall-clock timers. It does not measure CPU time or energy.
 *
 * Playwright is optional. Install one of these locally without changing
 * package.json if the benchmark is needed:
 *
 *   npm install --no-save --no-package-lock playwright-core
 *   # uses the installed Chrome through channel: chrome
 *
 * Live mode (--live --repo URL) is a separate, optional network experiment.
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { buildFixtureModel, fixtureResponse, fixtureSummary } from '../benchmarks/lib/github-fixtures.mjs';
import { startStaticServer } from '../benchmarks/lib/static-server.mjs';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/browser-benchmark.mjs [options]

Options:
  --runs <n>       Recorded warm runs (default 3, max 20)
  --warmup <n>     Warm-up runs not recorded (default 1, max 5)
  --headed         Show the browser
  --live           Use live GitHub instead of fixtures; requires --repo
  --repo <url>     Repository URL for --live
  --ref <ref>      Optional ref for --live
  --channel <name> Chrome channel (default "chrome"; falls back to bundled Chromium)
  --output <file>  Write the JSON report
  --json           Print the JSON report
  --keep           Keep temporary downloads and the static server directory

The workflow is: load page, select the general pack, discover the pinned fixture
revision, analyze selected documents, download the AI prompt, import a recorded
proposal fixture, and download the review JSON. No model call is made.
Playwright/playwright-core is optional and is not a package dependency.`);
  process.exit(0);
}
const runs = Math.max(1, Math.min(20, Number(value('--runs')) || 3));
const warmup = Math.max(0, Math.min(5, Number(value('--warmup')) || 1));
const live = args.includes('--live');
const headed = args.includes('--headed');
const keep = args.includes('--keep');
const channel = value('--channel') || 'chrome';
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const model = live ? null : buildFixtureModel();
const repositoryUrl = live ? value('--repo') : model.repository.url;
const repositoryRef = live ? value('--ref') || '' : model.repository.ref;
if (live && !repositoryUrl) {
  console.error('--live requires --repo <public GitHub repository URL>.');
  process.exit(2);
}
if (live) {
  console.error('Live mode is a separate optional network experiment; fixture mode is the reproducible default.');
}

const now = () => performance.now();
const round = value => Math.round(value * 1000) / 1000;
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const stats = values => {
  const finite = values.filter(value => typeof value === 'number' && Number.isFinite(value));
  if (!finite.length) return null;
  return { median_ms: round(median(finite)), min_ms: round(Math.min(...finite)), max_ms: round(Math.max(...finite)) };
};

let playwright;
try {
  playwright = await import('playwright-core');
} catch {
  try {
    playwright = await import('playwright');
  } catch {
    console.error('Playwright is not installed. Optional setup:');
    console.error('  npm install --no-save --no-package-lock playwright-core');
    console.error('Then rerun this script. Playwright is not a FASTER runtime dependency.');
    process.exit(2);
  }
}

let server;
let browser;
let tempDir;
try {
  server = await startStaticServer({ root: projectRoot });
  tempDir = mkdtempSync(join(tmpdir(), 'faster-browser-benchmark-'));
  const launchStarted = now();
  let usedChannel = channel;
  try {
    browser = await playwright.chromium.launch({ headless: !headed, channel });
  } catch {
    usedChannel = null;
    browser = await playwright.chromium.launch({ headless: !headed });
  }
  const coldBrowserLaunchMs = now() - launchStarted;
  const consoleErrors = new Set();

  async function runOnce(label) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      acceptDownloads: true
    });
    const page = await context.newPage();
    page.on('console', message => { if (message.type() === 'error') consoleErrors.add(`${label}: ${message.text()}`); });
    page.on('pageerror', error => consoleErrors.add(`${label}: ${error.message}`));
    if (!live) {
      await page.route('https://api.github.com/**', async route => {
        const response = fixtureResponse(route.request().url(), model);
        await route.fulfill({
          status: response.status,
          headers: response.headers,
          body: JSON.stringify(response.body)
        });
      });
    }
    const timings = {};
    const pageStarted = now();
    await page.goto(server.url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelectorAll('#preset option').length > 1, null, { timeout: 30000 });
    await page.waitForFunction(() => /Pack status/.test(document.getElementById('preset-help')?.textContent || ''), null, { timeout: 30000 });
    timings.page_load_ms = now() - pageStarted;

    await page.fill('#repository', repositoryUrl);
    if (repositoryRef) await page.fill('#ref', repositoryRef);
    await page.selectOption('#preset', 'general').catch(() => {});
    await page.waitForFunction(() => document.getElementById('preset')?.value === 'general', null, { timeout: 30000 });
    await page.waitForFunction(() => /Pack status/.test(document.getElementById('preset-help')?.textContent || ''), null, { timeout: 30000 });

    const discoveryStarted = now();
    await page.click('#scan-button');
    await page.waitForSelector('#inventory:not([hidden])', { timeout: 30000 });
    await page.waitForFunction(() => {
      const button = document.getElementById('analyze-selected');
      return button && !button.disabled;
    }, null, { timeout: 30000 });
    timings.discovery_ms = now() - discoveryStarted;
    const documentCount = await page.locator('#document-list input[type=checkbox]').count();
    const selectedCount = await page.locator('#document-list input[type=checkbox]:checked').count();
    if (!selectedCount) throw new Error('No documents were selected by the app.');

    const analysisStarted = now();
    await page.click('#analyze-selected');
    await page.waitForSelector('#results:not([hidden])', { timeout: 30000 });
    await page.waitForFunction(() => document.querySelectorAll('#questions .question').length > 0, null, { timeout: 30000 });
    timings.analysis_ms = now() - analysisStarted;
    const questionCount = await page.locator('#questions .question').count();
    const evidenceCount = await page.locator('#questions .evidence li').count();

    const promptStarted = now();
    const [promptDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.click('#download-ai')
    ]);
    timings.prompt_ms = now() - promptStarted;
    const promptPath = join(tempDir, `prompt-${label}.txt`);
    await promptDownload.saveAs(promptPath);
    const promptBytes = statSync(promptPath).size;
    rmSync(promptPath, { force: true });

    const proposals = [
      {
        questionId: 'ACC-001',
        suggestedAnswer: 'needs-investigation',
        explanation: 'Recorded benchmark proposal fixture. No model inference occurred.',
        evidenceIds: []
      }
    ];
    const importStarted = now();
    await page.evaluate(() => {
      const details = document.getElementById('ai-json')?.closest('details');
      if (details) details.open = true;
    });
    await page.fill('#ai-json', JSON.stringify(proposals));
    await page.click('#import-ai');
    await page.waitForFunction(() => /Imported 1/.test(document.getElementById('ai-message')?.textContent || ''), null, { timeout: 30000 });
    timings.proposal_import_ms = now() - importStarted;
    const proposalCount = await page.locator('.ai-proposal').count();

    const exportStarted = now();
    const [reviewDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.click('#download-json')
    ]);
    timings.export_ms = now() - exportStarted;
    const reviewPath = join(tempDir, `review-${label}.json`);
    await reviewDownload.saveAs(reviewPath);
    const reviewBytes = statSync(reviewPath).size;
    const review = JSON.parse(readFileSync(reviewPath, 'utf8'));
    rmSync(reviewPath, { force: true });

    await context.close();
    const resource = review.resource || {};
    return {
      timings,
      page: { document_count: documentCount, selected_count: selectedCount, question_count: questionCount, evidence_count: evidenceCount, proposal_count: proposalCount },
      prompt_bytes: promptBytes,
      review_bytes: reviewBytes,
      review: {
        review_id: review.reviewId || null,
        review_execution_id: review.reviewExecutionId || null,
        questions: review.questions?.length || 0,
        evidence: (review.questions || []).reduce((sum, question) => sum + (question.evidence?.length || 0), 0),
        human_reviewed: (review.questions || []).filter(question => question.reviewState === 'human-reviewed').length,
        ai_proposals: (review.questions || []).filter(question => question.aiProposal).length
      },
      telemetry: {
        github_requests: resource.summary?.github?.requests ?? null,
        github_cache_hits: resource.summary?.github?.cache_hits ?? null,
        github_cache_misses: resource.summary?.github?.cache_misses ?? null,
        documents_discovered: resource.summary?.retrieval?.documents_discovered ?? null,
        documents_retrieved: resource.summary?.retrieval?.documents_retrieved ?? null,
        issues_retrieved: resource.summary?.retrieval?.issues_retrieved ?? null,
        pull_requests_retrieved: resource.summary?.retrieval?.pull_requests_retrieved ?? null,
        evidence_candidates: resource.summary?.evidence?.candidates ?? null,
        evidence_processing_ms: resource.summary?.evidence?.duration_ms ?? null,
        prompts_generated: resource.summary?.prompts?.generated ?? null,
        prompts_downloaded: resource.summary?.prompts?.downloaded ?? null,
        exports_json: resource.summary?.exports?.json ?? null
      },
      resource_present: Boolean(review.resource)
    };
  }

  const cold = await runOnce('cold');
  for (let index = 0; index < warmup; index++) await runOnce(`warmup-${index + 1}`);
  const recorded = [];
  for (let index = 0; index < runs; index++) recorded.push(await runOnce(`run-${index + 1}`));

  const stepNames = ['page_load_ms', 'discovery_ms', 'analysis_ms', 'prompt_ms', 'proposal_import_ms', 'export_ms'];
  const stepStats = Object.fromEntries(stepNames.map(name => [name, stats(recorded.map(run => run.timings[name]))]));
  const last = recorded[recorded.length - 1];
  const report = {
    schema_version: '1.0.0',
    generated_at: new Date().toISOString(),
    mode: live ? 'live-network' : 'offline-fixtures',
    target: {
      repository: repositoryUrl,
      ref: repositoryRef || null,
      pack: 'general',
      fixture: model ? fixtureSummary(model) : null
    },
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      browser: browser.version(),
      channel: usedChannel,
      headless: !headed,
      viewport: { width: 1280, height: 900 }
    },
    cold_browser_launch_ms: round(coldBrowserLaunchMs),
    cold_page_load_ms: round(cold.timings.page_load_ms),
    warm_runs: runs,
    warmup_runs: warmup,
    steps: stepStats,
    cold_run: cold,
    last_run: last,
    review_metrics: last.review,
    telemetry: last.telemetry,
    console_errors: [...consoleErrors],
    measurement: {
      basis: 'wall-clock observations in the browser and Node process',
      not_measured: ['CPU time', 'energy', 'provider inference', 'network transferred bytes', 'screen-reader or AT behaviour'],
      note: 'This benchmark is not an environmental result. Wrap it with CodeCarbon for local energy estimation; never describe the result as remote inference energy.'
    },
    limitations: [
      live ? 'Live network mode uses a mutable GitHub repository.' : 'Offline fixture mode does not retrieve a real repository; it uses recorded GitHub API-shaped data.',
      'A new browser context/page is used per run but the browser binary is reused; cold browser startup is reported separately.',
      'Wall-clock time is not CPU time and does not include all machine contention.',
      'No human decisions were made; imported proposals are an unapproved fixture.',
      'No axe, screen-reader or assistive-technology test was run.',
      'The workflow uses a synthetic proposal fixture and does not call a model.'
    ]
  };
  const text = JSON.stringify(report, null, 2);
  if (value('--output')) {
    const outputPath = resolve(value('--output'));
    writeFileSync(outputPath, text + '\n');
    console.error(`Wrote ${outputPath}`);
  }
  if (args.includes('--json')) console.log(text);
  else {
    console.log('# Controlled browser review benchmark\n');
    console.log(`- Mode: ${report.mode}`);
    console.log(`- Target: ${repositoryUrl}${repositoryRef ? ` @ ${repositoryRef}` : ''}`);
    console.log(`- Browser: ${report.environment.browser} (${usedChannel || 'bundled'}), headless ${!headed}`);
    console.log(`- Cold browser launch: ${report.cold_browser_launch_ms} ms`);
    console.log(`- Cold page load: ${report.cold_page_load_ms} ms`);
    for (const name of stepNames) {
      const s = stepStats[name];
      if (s) console.log(`- ${name.replace(/_ms$/, '')}: ${s.median_ms} ms median (${s.min_ms}–${s.max_ms})`);
    }
    console.log(`- Questions: ${last.review.questions}; evidence candidates: ${last.review.evidence}`);
    console.log(`- GitHub requests: ${last.telemetry.github_requests}; cache hits: ${last.telemetry.github_cache_hits}`);
    console.log(`- Prompt bytes: ${last.prompt_bytes}; review JSON bytes: ${last.review_bytes}`);
    if (report.console_errors.length) console.log(`- Console errors: ${report.console_errors.length}`);
    console.log(`\n${report.measurement.note}`);
  }
} catch (error) {
  console.error(`Browser benchmark failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await server.close().catch(() => {});
  if (tempDir && !keep) rmSync(tempDir, { recursive: true, force: true });
}
