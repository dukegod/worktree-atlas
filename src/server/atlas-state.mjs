import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadStore, saveStore } from '../store.mjs';
import { discoverRepos, scanRepo } from '../scanner.mjs';
import { mapLimit } from '../git.mjs';
import { loadSessions, attachSessions } from '../sessions.mjs';
import { httpError } from './http.mjs';

function validateRoots(roots) {
  if (!Array.isArray(roots)) throw new Error('roots 必须是目录数组');
  const result = [];
  for (const raw of roots) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const resolved = path.resolve(raw.trim());
    result.push(resolved);
  }
  return [...new Set(result)];
}

/**
 * Owns every piece of mutable server state: persisted store, scan cache,
 * scan queue, per-repository locks and the folder-picker guard.
 *
 * Routes receive the returned object and never touch module-level state,
 * so an app instance can be created per process (or per test) safely.
 */
export async function createAtlas({ storeFile, server }) {
  const store = await loadStore(storeFile);
  const cache = {
    metas: [],
    data: null,
    at: 0,
    progress: null,
    sessions: [],
    sessionSources: {},
  };

  let scanChain = Promise.resolve();
  let pendingScans = 0;
  let pickerOpen = false;
  const locks = new Map();

  function recomputeSessionInfo() {
    if (!cache.data) return;
    const byAgent = {};
    let matched = 0;
    let subagents = 0;
    for (const repo of cache.data.repos || []) {
      for (const session of repo.sessions || []) {
        byAgent[session.agent] = (byAgent[session.agent] || 0) + 1;
        matched += 1;
      }
      subagents += repo.subagentCount || 0;
    }
    cache.data.sessionsInfo = {
      loaded: cache.sessions.length,
      matched,
      byAgent,
      subagents,
      sources: cache.sessionSources,
      error: cache.sessionLoadError || null,
    };
  }

  async function doScan({ rediscover = false } = {}) {
    try {
      if (rediscover || cache.metas.length === 0) {
        cache.progress = { phase: 'discovering', done: 0, total: 0 };
        cache.metas = await discoverRepos(store.config);
      }
      if (!cache.data) cache.data = { generatedAt: null, repos: [] };
      const metas = cache.metas;
      if (rediscover) {
        const valid = new Set(metas.map((meta) => meta.id));
        cache.data.repos = cache.data.repos.filter((repo) => valid.has(repo.id));
      }
      cache.progress = { phase: 'scanning', done: 0, total: metas.length };
      let done = 0;
      await mapLimit(metas, 6, async (meta) => {
        const scanned = await scanRepo(meta, store);
        const index = cache.data.repos.findIndex((repo) => repo.id === meta.id);
        if (index >= 0) cache.data.repos[index] = scanned;
        else cache.data.repos.push(scanned);
        cache.data.repos.sort(
          (a, b) => a.name.localeCompare(b.name) || a.mainPath.localeCompare(b.mainPath),
        );
        done++;
        cache.progress = { phase: 'scanning', done, total: metas.length };
      });
      cache.progress = { phase: 'sessions', done: 0, total: 1 };
      cache.sessionLoadError = null;
      try {
        const loaded = await loadSessions(store.config);
        cache.sessions = loaded.sessions;
        cache.sessionSources = loaded.sources;
        await attachSessions(cache.data.repos, loaded.sessions);
      } catch (error) {
        cache.sessions = [];
        cache.sessionSources = {
          claude: { enabled: store.config.sessionSources?.claude !== false, loaded: 0, error: null },
          codex: { enabled: store.config.sessionSources?.codex !== false, loaded: 0, error: null },
          orca: { enabled: store.config.sessionSources?.orca !== false, loaded: 0, error: null },
        };
        cache.sessionLoadError = error?.message || String(error);
      }
      recomputeSessionInfo();
      cache.progress = { phase: 'sessions', done: 1, total: 1 };
      cache.data.generatedAt = new Date().toISOString();
      cache.at = Date.now();
    } finally {
      cache.progress = null;
    }
  }

  function runScan(opts = {}) {
    pendingScans++;
    const prev = scanChain;
    const job = prev
      .catch(() => {})
      .then(() => doScan(opts))
      .finally(() => {
        pendingScans--;
      });
    scanChain = job.catch(() => {});
    return job;
  }

  function statePayload() {
    return {
      generatedAt: cache.data?.generatedAt || null,
      scanning: pendingScans > 0,
      progress: cache.progress,
      config: store.config,
      repos: cache.data?.repos || [],
      sessionsInfo: cache.data?.sessionsInfo || null,
      history: store.history,
      server: { version: server.version, port: server.port, host: server.host },
    };
  }

  function withRepoLock(key, fn) {
    const prev = locks.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    locks.set(
      key,
      next.catch(() => {}),
    );
    return next;
  }

  function pushHistory(entry) {
    store.history.push({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      ...entry,
    });
    if (store.history.length > 100) store.history = store.history.slice(-100);
  }

  async function refreshRepo(meta) {
    const fresh = await scanRepo(meta, store);
    await attachSessions([fresh], cache.sessions || []);
    if (!cache.data) {
      cache.data = { generatedAt: new Date().toISOString(), repos: [fresh] };
    } else {
      const index = cache.data.repos.findIndex((r) => r.id === meta.id);
      if (index >= 0) cache.data.repos[index] = fresh;
      else cache.data.repos.push(fresh);
      cache.data.repos.sort(
        (a, b) => a.name.localeCompare(b.name) || a.mainPath.localeCompare(b.mainPath),
      );
      cache.data.generatedAt = new Date().toISOString();
    }
    recomputeSessionInfo();
    cache.at = Date.now();
  }

  async function applyRoots(roots) {
    const cleaned = validateRoots(roots);
    if (cleaned.length === 0) {
      throw httpError('至少需要一个扫描根目录', 400);
    }
    for (const root of cleaned) {
      let st;
      try {
        st = await fs.stat(root);
      } catch {
        throw httpError(`目录不存在：${root}`, 400);
      }
      if (!st.isDirectory()) {
        throw httpError(`不是目录：${root}`, 400);
      }
    }
    store.config.roots = cleaned;
    await saveStore(storeFile, store);
  }

  return {
    store,
    cache,
    get pendingScans() {
      return pendingScans;
    },
    get pickerOpen() {
      return pickerOpen;
    },
    set pickerOpen(value) {
      pickerOpen = value;
    },
    runScan,
    statePayload,
    withRepoLock,
    pushHistory,
    refreshRepo,
    applyRoots,
    save: () => saveStore(storeFile, store),
  };
}
