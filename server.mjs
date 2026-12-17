import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadStore, saveStore, defaultStore } from './src/store.mjs';
import { discoverRepos, scanRepo } from './src/scanner.mjs';
import { performAction, ActionError } from './src/operations.mjs';
import { mapLimit } from './src/git.mjs';
import { loadSessions, attachSessions } from './src/sessions.mjs';
import { pickDirectory } from './src/picker.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.ATLAS_DATA_DIR || path.join(ROOT, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4317);
const VERSION = '0.1.0';

const store = await loadStore(STORE_FILE);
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
      cache.sessionSources = Object.fromEntries(
        Object.entries(store.config.sessionSources).map(([key, enabled]) => [
          key, { enabled, loaded: 0, error: null },
        ]),
      );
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
    server: { version: VERSION, port: PORT, host: HOST },
  };
}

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

const locks = new Map();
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

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJson(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    throw Object.assign(new Error('Content-Type 必须是 application/json'), { status: 415 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) {
      throw Object.assign(new Error('request body too large'), { status: 413 });
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid JSON body'), { status: 400 });
  }
}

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    rel = pathname;
  }
  if (rel === '/') rel = '/index.html';
  const abs = path.resolve(PUBLIC_DIR, `.${rel}`);
  if (abs !== PUBLIC_DIR && !abs.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const data = await fs.readFile(abs);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(abs)] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

async function handleApi(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, version: VERSION, uptime: process.uptime() });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    if (!cache.data) {
      cache.data = { generatedAt: null, repos: [] };
      if (pendingScans === 0 && store.config.roots.length > 0) {
        runScan({ rediscover: true }).catch(() => {});
      }
    }
    sendJson(res, 200, statePayload());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/pick-directory') {
    const body = await readJson(req);
    if (pickerOpen) {
      throw Object.assign(new Error('系统文件夹选择器已打开，请先完成选择或取消'), { status: 409 });
    }
    pickerOpen = true;
    try {
      const initialDir = typeof body.initialDir === 'string' ? body.initialDir.trim() : '';
      const picked = await pickDirectory({ initialDir });
      sendJson(res, 200, { ok: true, ...picked });
    } finally {
      pickerOpen = false;
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/api/scan') {
    const body = await readJson(req);
    if (Array.isArray(body.roots)) await applyRoots(body.roots);
    if (store.config.roots.length === 0) {
      throw Object.assign(new Error('请先选择扫描目录'), { status: 400 });
    }
    if (pendingScans === 0) runScan({ rediscover: true }).catch(() => {});
    sendJson(res, 200, statePayload());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/config') {
    const body = await readJson(req);
    if (Array.isArray(body.roots)) {
      await applyRoots(body.roots);
    }
    if (body.maxDepth !== undefined) {
      const depth = Number(body.maxDepth);
      if (!Number.isFinite(depth) || depth < 1 || depth > 12) {
        throw Object.assign(new Error('扫描深度需在 1-12 之间'), { status: 400 });
      }
      store.config.maxDepth = Math.trunc(depth);
      await saveStore(STORE_FILE, store);
    }
    if (body.sessionSources && typeof body.sessionSources === 'object') {
      for (const key of Object.keys(store.config.sessionSources)) {
        if (typeof body.sessionSources[key] === 'boolean') {
          store.config.sessionSources[key] = body.sessionSources[key];
        }
      }
      await saveStore(STORE_FILE, store);
    }
    if (store.config.roots.length > 0) runScan({ rediscover: true }).catch(() => {});
    sendJson(res, 200, statePayload());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/actions') {
    if (pendingScans > 0) {
      throw Object.assign(new Error('正在扫描仓库，请等待扫描完成后再操作'), { status: 409 });
    }
    const body = await readJson(req);
    const { action, repoId } = body;
    if (!action) throw Object.assign(new Error('缺少 action'), { status: 400 });
    if (!repoId) throw Object.assign(new Error('缺少 repoId'), { status: 400 });
    const meta = cache.metas.find((m) => m.id === repoId);
    if (!meta) {
      throw Object.assign(new Error('项目不存在，请先重新扫描'), { status: 404 });
    }

    const response = await withRepoLock(repoId, async () => {
      const repo = await scanRepo(meta, store);
      let result;
      let httpStatus = 200;
      try {
        const outcome = await performAction({ store, repo, payload: body });
        pushHistory({
          repoId,
          repoName: meta.name,
          action,
          target: outcome.target || body.branch || body.worktreePath || '',
          ok: true,
          message: outcome.message || '操作成功',
          log: outcome.log || '',
        });
        result = { ok: true, ...outcome };
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        pushHistory({
          repoId,
          repoName: meta.name,
          action,
          target: body.branch || body.worktreePath || '',
          ok: false,
          message: error.message,
          log: error.details?.log || '',
        });
        httpStatus = error.status || 400;
        result = {
          ok: false,
          error: error.message,
          code: error.code,
          details: error.details || {},
        };
      }
      await saveStore(STORE_FILE, store);
      await refreshRepo(meta);
      return { httpStatus, result };
    });

    sendJson(res, response.httpStatus, { ...response.result, state: statePayload() });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/open-session') {
    const body = await readJson(req);
    const { agent = 'codex' } = body;
    if (agent !== 'codex' && agent !== 'joycode') {
      throw Object.assign(new Error('不支持的会话来源'), { status: 400 });
    }
    const scheme = agent === 'joycode' ? 'joycode-cli' : 'codex';
    const threadId = typeof body.threadId === 'string' ? body.threadId.trim() : '';
    const childThreadId =
      typeof body.childThreadId === 'string' ? body.childThreadId.trim() : '';
    const validId = (id) => agent === 'joycode'
      ? /^[a-z0-9][a-z0-9._:-]{0,255}$/i.test(id)
      : /^[A-Za-z0-9._-]{4,128}$/.test(id);
    if (!validId(threadId) || (childThreadId && !validId(childThreadId))) {
      throw Object.assign(new Error('无效的会话 ID'), { status: 400 });
    }
    const openThread = (id) =>
      new Promise((resolve, reject) => {
        const url = `${scheme}://threads/${encodeURIComponent(id)}`;
        const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
        execFile(command, [url], { timeout: 5000 }, (error) =>
          error ? reject(error) : resolve(),
        );
      });
    try {
      await openThread(threadId);
      if (childThreadId) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        await openThread(childThreadId);
      }
      sendJson(res, 200, { ok: true, opened: childThreadId ? 2 : 1 });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: `无法打开 agent 应用：${error.message}` });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'API not found' });
}

async function applyRoots(roots) {
  const cleaned = validateRoots(roots);
  if (cleaned.length === 0) {
    throw Object.assign(new Error('至少需要一个扫描根目录'), { status: 400 });
  }
  for (const root of cleaned) {
    let st;
    try {
      st = await fs.stat(root);
    } catch {
      throw Object.assign(new Error(`目录不存在：${root}`), { status: 400 });
    }
    if (!st.isDirectory()) {
      throw Object.assign(new Error(`不是目录：${root}`), { status: 400 });
    }
  }
  store.config.roots = cleaned;
  await saveStore(STORE_FILE, store);
}

const server = http.createServer(async (req, res) => {
  let url = null;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url.pathname);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(req, res, url.pathname);
    } else {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
    }
  } catch (error) {
    const status = error?.status || 500;
    if (url?.pathname?.startsWith('/api/')) {
      sendJson(res, status, { ok: false, error: error?.message || '服务器内部错误' });
    } else {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(error?.message || 'Server error');
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Worktree Atlas running at http://${HOST}:${PORT}`);
  console.log(`  data dir: ${DATA_DIR}`);
  console.log(
    `  scan roots: ${store.config.roots.join(', ') || '未配置（请在页面中选择要扫描的目录）'}`,
  );
});
