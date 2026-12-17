import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { defaultStore, loadStore } from '../src/store.mjs';
import { discoverRepos } from '../src/scanner.mjs';

test('default store has no scan roots and missing store does not fall back to home directory', async () => {
  const store = defaultStore();
  assert.equal(store.config.sessionSources.joycode, true);
  assert.deepEqual(store.config.roots, []);

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-store-'));
  try {
    const loaded = await loadStore(path.join(dir, 'missing.json'));
    assert.deepEqual(loaded.config.roots, []);
    const metas = await discoverRepos(loaded.config);
    assert.deepEqual(metas, []);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('loadStore preserves persisted roots and explicit empty roots', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-store-'));
  try {
    const file = path.join(dir, 'store.json');
    await fs.writeFile(
      file,
      JSON.stringify({ version: 1, config: { roots: ['/tmp/projects'], maxDepth: 4 } }),
    );
    const loaded = await loadStore(file);
    assert.deepEqual(loaded.config.roots, ['/tmp/projects']);
    assert.equal(loaded.config.maxDepth, 4);
    assert.equal(loaded.config.sessionSources.joycode, true);

    await fs.writeFile(file, JSON.stringify({ version: 1, config: { roots: [], sessionSources: { joycode: false } } }));
    const emptied = await loadStore(file);
    assert.deepEqual(emptied.config.roots, []);
    assert.equal(emptied.config.sessionSources.joycode, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
