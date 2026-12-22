import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server/app.mjs';
import { createAtlas } from '../src/server/atlas-state.mjs';
import { loadConfig, VERSION } from '../src/server/config.mjs';

/** Boots a throwaway server on an ephemeral port with an empty data dir (no scans, no user data). */
async function startServer() {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-server-'));
  const config = { ...loadConfig(), dataDir, storeFile: path.join(dataDir, 'store.json') };
  const atlas = await createAtlas({
    storeFile: config.storeFile,
    server: { version: config.version, host: '127.0.0.1', port: config.port },
  });
  const server = createApp({ atlas, config });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    config,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(dataDir, { recursive: true, force: true });
    },
  };
}

async function withServer(fn) {
  const app = await startServer();
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

test('health and state report the package version and an empty, unscanned payload', async () => {
  await withServer(async ({ base }) => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.version, VERSION);

    const state = await fetch(`${base}/api/state`);
    assert.equal(state.status, 200);
    const body = await state.json();
    assert.deepEqual(body.config.roots, []);
    assert.deepEqual(body.repos, []);
    assert.equal(body.scanning, false);
    assert.equal(body.server.version, VERSION);
    assert.equal(body.server.host, '127.0.0.1');
  });
});

test('static files come from web/ and never escape it', async () => {
  await withServer(async ({ base }) => {
    const index = await fetch(`${base}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(await index.text(), /<title>Worktree Atlas<\/title>/);

    const script = await fetch(`${base}/app.js`);
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /javascript/);
    assert.equal(script.headers.get('cache-control'), 'no-store');

    const missing = await fetch(`${base}/nope.txt`);
    assert.equal(missing.status, 404);

    // Encoded separator keeps the segment intact for the server, which must refuse to leave web/.
    const escape = await fetch(`${base}/..%2fpackage.json`);
    assert.equal(escape.status, 403);

    const post = await fetch(`${base}/app.js`, { method: 'POST' });
    assert.equal(post.status, 405);
  });
});

test('unknown API routes and wrong methods return a JSON 404', async () => {
  await withServer(async ({ base }) => {
    const unknown = await fetch(`${base}/api/nope`);
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), { ok: false, error: 'API not found' });

    const wrongMethod = await fetch(`${base}/api/health`, { method: 'POST' });
    assert.equal(wrongMethod.status, 404);
  });
});

test('write endpoints require JSON and validate their input', async () => {
  await withServer(async ({ base }) => {
    const noJson = await fetch(`${base}/api/config`, { method: 'POST', body: '{}' });
    assert.equal(noJson.status, 415);

    const badJson = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    assert.equal(badJson.status, 400);

    const badDepth = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ maxDepth: 99 }),
    });
    assert.equal(badDepth.status, 400);
    assert.match((await badDepth.json()).error, /1-12/);

    const scanWithoutRoots = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(scanWithoutRoots.status, 400);
    assert.match((await scanWithoutRoots.json()).error, /请先选择扫描目录/);

    const unknownRepo = await fetch(`${base}/api/actions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'rebase', repoId: 'missing' }),
    });
    assert.equal(unknownRepo.status, 404);
  });
});

test('saving config persists to the data dir without starting a scan', async () => {
  await withServer(async ({ base, config }) => {
    const response = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ maxDepth: 4, sessionSources: { codex: false } }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.config.maxDepth, 4);
    assert.equal(body.config.sessionSources.codex, false);
    assert.equal(body.scanning, false);

    const saved = JSON.parse(await fs.readFile(config.storeFile, 'utf8'));
    assert.equal(saved.config.maxDepth, 4);
    assert.equal(saved.config.sessionSources.codex, false);
  });
});
