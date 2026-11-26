import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFixtureModel, fixtureResponse, fixtureSummary, loadFixture} from '../benchmarks/lib/github-fixtures.mjs';
import {startStaticServer} from '../benchmarks/lib/static-server.mjs';
import {fileURLToPath} from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

test('The GitHub benchmark fixture is internally consistent', () => {
  const fixture = loadFixture();
  const model = buildFixtureModel(fixture);
  assert.equal(model.tree.length, 6);
  assert.equal(model.tree.filter(file => /\.md$/.test(file.path)).length, 4);
  for (const file of model.tree) {
    assert.equal(file.type, 'blob');
    assert.equal(file.size, Buffer.byteLength(model.blobs.get(file.sha), 'utf8'));
  }
  assert.equal(model.issues.length, 2);
  assert.equal(model.pulls.length, 2);
  assert.deepEqual(fixtureSummary(model), {
    repository: 'https://github.com/faster-benchmark/fixture',
    commit_sha: '1111111111111111111111111111111111111111',
    tree_sha: '2222222222222222222222222222222222222222',
    files: 6,
    document_files: 4,
    code_files: 2,
    issues: 2,
    pull_requests: 2,
    bytes: 1755
  });
});

test('Fixture responses cover repository, commit, tree, blob and discussion routes', () => {
  const model = buildFixtureModel();
  const repo = fixtureResponse('https://api.github.com/repos/faster-benchmark/fixture', model);
  assert.equal(repo.status, 200);
  assert.equal(repo.body.private, false);
  assert.equal(repo.body.default_branch, 'main');
  assert.equal(repo.headers['access-control-allow-origin'], '*');

  const commit = fixtureResponse('https://api.github.com/repos/faster-benchmark/fixture/commits/main', model);
  assert.equal(commit.body.sha, model.commitSha);
  assert.equal(commit.body.commit.tree.sha, model.treeSha);

  const tree = fixtureResponse(`https://api.github.com/repos/faster-benchmark/fixture/git/trees/${model.treeSha}?recursive=1`, model);
  assert.equal(tree.body.tree.length, 6);

  const readme = model.tree.find(file => file.path === 'README.md');
  const blob = fixtureResponse(`https://api.github.com/repos/faster-benchmark/fixture/git/blobs/${readme.sha}`, model);
  assert.equal(blob.body.encoding, 'base64');
  assert.match(Buffer.from(blob.body.content, 'base64').toString('utf8'), /FASTER benchmark fixture/);

  const issues = fixtureResponse('https://api.github.com/repos/faster-benchmark/fixture/issues?state=all', model);
  assert.equal(issues.body.length, 2);
  const pulls = fixtureResponse('https://api.github.com/repos/faster-benchmark/fixture/pulls?state=all', model);
  assert.equal(pulls.body.length, 2);
  assert.equal(fixtureResponse('https://api.github.com/repos/other/repo', model).status, 404);
});

test('The benchmark static server serves the app and returns 204 for favicon', async () => {
  const server = await startStaticServer({root:projectRoot});
  try {
    const page = await fetch(server.url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Repository Review Assistant/);
    const module = await fetch(`${server.url}src/resource-ids.js`);
    assert.equal(module.status, 200);
    assert.match(module.headers.get('content-type'), /javascript/);
    const favicon = await fetch(`${server.url}favicon.ico`);
    assert.equal(favicon.status, 204);
    const missing = await fetch(`${server.url}does-not-exist`);
    assert.equal(missing.status, 404);
  } finally {
    await server.close();
  }
});
