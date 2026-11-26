/**
 * Build deterministic GitHub API responses for the browser benchmark.
 * This module is testable without a browser and never performs network I/O.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/github/fixture.json', import.meta.url));

export function loadFixture(path = FIXTURE_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function buildFixtureModel(fixture = loadFixture()) {
  const files = Object.entries(fixture.files).sort(([a], [b]) => a.localeCompare(b)).map(([path, text], index) => ({
    path,
    type: 'blob',
    size: Buffer.byteLength(text, 'utf8'),
    sha: `blob-${index + 1}`
  }));
  const blobs = new Map(files.map((file, index) => [file.sha, fixture.files[file.path]]));
  return {
    repository: fixture.repository,
    metadata: fixture.metadata,
    treeSha: fixture.repository.treeSha,
    commitSha: fixture.repository.commitSha,
    tree: files,
    blobs,
    issues: fixture.issues,
    pulls: fixture.pulls
  };
}

const jsonHeaders = body => ({
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'x-ratelimit-limit,x-ratelimit-remaining,x-ratelimit-reset,content-length',
  'x-ratelimit-limit': '60',
  'x-ratelimit-remaining': '59',
  'x-ratelimit-reset': '1795176000',
  'content-length': String(Buffer.byteLength(JSON.stringify(body), 'utf8'))
});

const response = (status, body) => ({ status, body, headers: jsonHeaders(body) });

/** Match a GitHub API URL to a fixture response. Returns 404 for unknown paths. */
export function fixtureResponse(url, model = buildFixtureModel()) {
  const parsed = new URL(String(url));
  if (parsed.hostname !== 'api.github.com') return response(404, { message: 'Not a GitHub API fixture URL.' });
  const base = `/repos/${model.repository.owner}/${model.repository.repo}`;
  const path = parsed.pathname;
  if (path === base) return response(200, { private: false, ...model.metadata });
  if (path === `${base}/commits/${model.repository.ref}` || path.startsWith(`${base}/commits/`)) {
    return response(200, { sha: model.commitSha, commit: { tree: { sha: model.treeSha } } });
  }
  if (path === `${base}/git/trees/${model.treeSha}`) {
    return response(200, { truncated: false, tree: model.tree });
  }
  if (path.startsWith(`${base}/git/blobs/`)) {
    const sha = path.slice(`${base}/git/blobs/`.length);
    const text = model.blobs.get(sha);
    if (text === undefined) return response(404, { message: 'No fixture blob.' });
    return response(200, { encoding: 'base64', content: Buffer.from(text, 'utf8').toString('base64') });
  }
  if (path === `${base}/issues`) return response(200, model.issues);
  if (path === `${base}/pulls`) return response(200, model.pulls);
  return response(404, { message: `No fixture for ${path}` });
}

export function fixtureSummary(model = buildFixtureModel()) {
  return {
    repository: model.repository.url,
    commit_sha: model.commitSha,
    tree_sha: model.treeSha,
    files: model.tree.length,
    document_files: model.tree.filter(file => /\.(md|html?|txt)$/.test(file.path)).length,
    code_files: model.tree.filter(file => /\.(js|json)$/.test(file.path)).length,
    issues: model.issues.length,
    pull_requests: model.pulls.length,
    bytes: model.tree.reduce((sum, file) => sum + file.size, 0)
  };
}
