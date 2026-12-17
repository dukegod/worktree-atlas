import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { remoteToWebUrl } from './git.mjs';

const EDGE_BYTES = 192 * 1024;
const FIRST_LINE_BYTES = 1024 * 1024;

export function defaultSessionPaths(env = process.env) {
  const home = os.homedir();
  return {
    claudeDir: env.ATLAS_CLAUDE_DIR || path.join(home, '.claude', 'projects'),
    codexHome: env.ATLAS_CODEX_HOME || path.join(home, '.codex'),
    joycodeHome: env.ATLAS_JOYCODE_HOME || env.JOYCODE_HOME || path.join(home, '.joycode'),
    orcaDir:
      env.ATLAS_ORCA_DIR ||
      (process.platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support', 'Orca')
        : path.join(home, '.config', 'Orca')),
  };
}

function isoFromValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const time = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString();
}

function timeValue(iso) {
  const time = Date.parse(iso || '');
  return Number.isFinite(time) ? time : 0;
}

function cleanTitle(value) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 200) : null;
}

function cleanPath(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sourceEnabled(config, key) {
  return config?.sessionSources?.[key] !== false;
}

async function listFilesRecursive(root, { suffix = null, maxDepth = 6 } = {}) {
  const results = [];
  async function walk(dir, depth) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) await walk(full, depth + 1);
      } else if (entry.isFile() && (!suffix || entry.name.endsWith(suffix))) {
        results.push(full);
      }
    }
  }
  await walk(root, 0);
  return results;
}

async function readHeadAndTail(file) {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    const size = stat.size;
    const headLength = Math.min(size, EDGE_BYTES);
    const head = Buffer.alloc(headLength);
    let read = 0;
    while (read < headLength) {
      const result = await handle.read(head, read, headLength - read, read);
      if (!result.bytesRead) break;
      read += result.bytesRead;
    }
    const tailStart = Math.max(0, size - EDGE_BYTES);
    const tailLength = size - tailStart;
    const tail = Buffer.alloc(tailLength);
    let tailRead = 0;
    while (tailRead < tailLength) {
      const result = await handle.read(tail, tailRead, tailLength - tailRead, tailStart + tailRead);
      if (!result.bytesRead) break;
      tailRead += result.bytesRead;
    }
    return {
      stat,
      head: head.subarray(0, read).toString('utf8'),
      headTruncated: size > headLength,
      tail: tail.subarray(0, tailRead).toString('utf8'),
      tailTruncated: tailStart > 0,
    };
  } finally {
    await handle.close();
  }
}

function parseJsonLines(text, { dropFirst = false, dropLast = false } = {}) {
  let lines = String(text || '').split('\n');
  if (dropFirst) lines = lines.slice(1);
  if (dropLast) lines = lines.slice(0, -1);
  const records = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      /* partial or malformed line: skip */
    }
  }
  return records;
}

async function readRolloutMeta(file) {
  const handle = await fs.open(file, 'r');
  try {
    // Stop at the metadata record instead of parsing subsequent chat messages.
    const lines = handle.readLines({ end: FIRST_LINE_BYTES - 1, autoClose: false });
    for await (const line of lines) {
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        continue;
      }
      if (record?.type === 'session_meta') return { meta: record, stat: await handle.stat() };
    }
    return null;
  } finally {
    await handle.close();
  }
}

/* ---------------- Claude Code ---------------- */

async function loadClaudeSessions(claudeDir) {
  let projectEntries;
  try {
    projectEntries = await fs.readdir(claudeDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const candidates = new Map();
  for (const project of projectEntries) {
    if (!project.isDirectory()) continue;
    const projectDir = path.join(claudeDir, project.name);
    let files;
    try {
      files = await fs.readdir(projectDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.jsonl')) continue;
      const sessionId = file.name.slice(0, -'.jsonl'.length);
      const fullPath = path.join(projectDir, file.name);
      let stat;
      try {
        stat = await fs.stat(fullPath);
      } catch {
        continue;
      }
      const previous = candidates.get(sessionId);
      if (!previous || stat.mtimeMs > previous.stat.mtimeMs) {
        candidates.set(sessionId, { sessionId, projectDir, fullPath, stat });
      }
    }
  }

  const sessions = [];
  for (const candidate of candidates.values()) {
    let edges;
    try {
      edges = await readHeadAndTail(candidate.fullPath);
    } catch {
      continue;
    }
    const headRecords = parseJsonLines(edges.head, { dropLast: edges.headTruncated });
    const tailRecords = parseJsonLines(edges.tail, { dropFirst: edges.tailTruncated });
    const records = [...headRecords, ...tailRecords];

    let cwd = null;
    let branch = null;
    let title = null;
    let firstTimestamp = null;
    let lastTimestamp = null;
    for (const record of records) {
      if (cleanPath(record.cwd)) cwd = cleanPath(record.cwd);
      if (typeof record.gitBranch === 'string' && record.gitBranch) branch = record.gitBranch;
      if (record.type === 'ai-title') title = cleanTitle(record.aiTitle) || title;
      else if (record.type === 'custom-title') title = cleanTitle(record.customTitle) || title;
      if (record.timestamp) {
        if (!firstTimestamp) firstTimestamp = record.timestamp;
        lastTimestamp = record.timestamp;
      }
    }
    if (!cwd) continue;

    let subagentCount = 0;
    try {
      const subagentFiles = await listFilesRecursive(
        path.join(candidate.projectDir, candidate.sessionId, 'subagents'),
        { suffix: '.jsonl', maxDepth: 6 },
      );
      subagentCount = subagentFiles.length;
    } catch {
      /* no subagents */
    }

    sessions.push({
      key: `claude:${candidate.sessionId}`,
      agent: 'claude',
      provider: 'claude',
      sessionId: candidate.sessionId,
      title,
      cwd,
      branch: branch && branch !== 'HEAD' ? branch : null,
      repositoryUrl: null,
      createdAt:
        isoFromValue(firstTimestamp) ||
        isoFromValue(edges.stat.birthtimeMs) ||
        isoFromValue(edges.stat.mtimeMs),
      updatedAt: isoFromValue(lastTimestamp) || isoFromValue(edges.stat.mtimeMs),
      subagent: false,
      subagentCount,
      linkedCodexId: null,
      orcaSessionId: null,
    });
  }
  return sessions;
}

/* ---------------- Codex and JoyCode rollouts ---------------- */

async function readRolloutIndex(indexFile) {
  const map = new Map();
  let text;
  try {
    text = await fs.readFile(indexFile, 'utf8');
  } catch {
    return map;
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const entry = JSON.parse(trimmed);
      if (!entry?.id) continue;
      const previous = map.get(entry.id);
      if (!previous || timeValue(entry.updated_at) >= timeValue(previous.updatedAt)) {
        map.set(entry.id, {
          title: cleanTitle(entry.thread_name),
          updatedAt: isoFromValue(entry.updated_at),
        });
      }
    } catch {
      /* ignore malformed line */
    }
  }
  return map;
}

function rolloutIdFromFilename(file) {
  const match = path
    .basename(file)
    .match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i);
  return match ? match[1] : path.basename(file, '.jsonl');
}

async function loadRolloutSessions(agent, home) {
  const index = await readRolloutIndex(path.join(home, 'session_index.jsonl'));
  const files = await listFilesRecursive(path.join(home, 'sessions'), {
    suffix: '.jsonl',
    maxDepth: 5,
  });
  const sessions = new Map();

  for (const file of files) {
    let header;
    try {
      header = await readRolloutMeta(file);
    } catch {
      continue;
    }
    if (!header) continue;
    const { meta, stat } = header;
    const payload = meta.payload || {};
    const cwd = cleanPath(payload.cwd);
    if (!cwd) continue;
    const spawn = payload.source?.subagent?.thread_spawn;
    const parentSessionId = cleanPath(spawn?.parent_thread_id) || cleanPath(payload.parent_thread_id);
    const subagent = Boolean(payload.source?.subagent || (agent === 'joycode' && parentSessionId));
    // JoyCode children can share session_id with their parent. Prefer the thread's own ID.
    const legacyId = cleanPath(payload.session_id);
    const sharedId = agent === 'joycode' && legacyId === parentSessionId;
    const sessionId = cleanPath(payload.id) || (!sharedId && legacyId) || rolloutIdFromFilename(file);
    const git = payload.git && typeof payload.git === 'object' ? payload.git : {};
    const titleEntry = index.get(sessionId);
    const session = {
      key: `${agent}:${sessionId}`,
      agent,
      provider: payload.model_provider || agent,
      sessionId,
      title: titleEntry?.title || null,
      cwd,
      branch: typeof git.branch === 'string' && git.branch ? git.branch : null,
      repositoryUrl: cleanPath(git.repository_url),
      createdAt: isoFromValue(payload.timestamp || meta.timestamp) || isoFromValue(stat.birthtimeMs),
      updatedAt: isoFromValue(stat.mtimeMs),
      subagent,
      subagentCount: 0,
      subagentNickname: cleanTitle(payload.agent_nickname),
      subagentPath: cleanTitle(spawn?.agent_path || payload.agent_path),
      parentSessionId,
      linkedCodexId: null,
      orcaSessionId: null,
    };
    const previous = sessions.get(sessionId);
    if (!previous || timeValue(session.updatedAt) >= timeValue(previous.updatedAt)) {
      sessions.set(sessionId, session);
    }
  }
  return [...sessions.values()];
}

/* ---------------- Orca ---------------- */

async function loadOrcaSessions(orcaDir) {
  const dbPath = path.join(orcaDir, 'agent-session-domain.db');
  try {
    await fs.access(dbPath);
  } catch {
    return [];
  }
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    throw new Error('当前 Node 版本不支持读取 Orca 会话数据库（需要 node:sqlite）');
  }
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
  } catch (error) {
    throw new Error(`无法打开 Orca 会话数据库：${error.message}`);
  }
  let rows;
  try {
    rows = db.prepare('SELECT session_id, record_json FROM agent_session_records').all();
  } catch (error) {
    throw new Error(`读取 Orca agent_session_records 失败：${error.message}`);
  } finally {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }

  const sessions = [];
  for (const row of rows) {
    let record;
    try {
      record = JSON.parse(row.record_json);
    } catch {
      continue;
    }
    const location = record.location || {};
    const workspaceId = typeof location.workspaceId === 'string' ? location.workspaceId : '';
    const separator = workspaceId.indexOf('::');
    const cwd = cleanPath(separator >= 0 ? workspaceId.slice(separator + 2) : workspaceId);
    if (!cwd) continue;

    let linkedCodexId = null;
    for (const chainEntry of record.providerHandleChain || []) {
      const handle = chainEntry?.handle;
      if (handle?.provider === 'codex' && handle?.threadId) linkedCodexId = handle.threadId;
    }

    sessions.push({
      key: `orca:${row.session_id}`,
      agent: 'orca',
      provider: record.provider || null,
      sessionId: record.sessionId || row.session_id,
      title: cleanTitle(record.conversationName),
      cwd,
      branch: null,
      repositoryUrl: null,
      createdAt: isoFromValue(record.createdAt),
      updatedAt: isoFromValue(record.updatedAt || record.createdAt),
      subagent: false,
      subagentCount: 0,
      linkedCodexId,
      orcaSessionId: record.sessionId || row.session_id,
      workspaceKind: location.workspaceKind || null,
    });
  }
  return sessions;
}

/* ---------------- merge + load ---------------- */

async function safeLoad(fn) {
  try {
    return { sessions: await fn(), error: null };
  } catch (error) {
    return { sessions: [], error: error?.message || String(error) };
  }
}

export async function loadSessions(config, overrides = {}) {
  const paths = { ...defaultSessionPaths(), ...overrides };
  const flags = {
    claude: sourceEnabled(config, 'claude'),
    codex: sourceEnabled(config, 'codex'),
    orca: sourceEnabled(config, 'orca'),
    joycode: sourceEnabled(config, 'joycode'),
  };

  const [claudeResult, codexResult, orcaResult, joycodeResult] = await Promise.all([
    flags.claude
      ? safeLoad(() => loadClaudeSessions(paths.claudeDir))
      : Promise.resolve({ sessions: [], error: null }),
    flags.codex
      ? safeLoad(() => loadRolloutSessions('codex', paths.codexHome))
      : Promise.resolve({ sessions: [], error: null }),
    flags.orca
      ? safeLoad(() => loadOrcaSessions(paths.orcaDir))
      : Promise.resolve({ sessions: [], error: null }),
    flags.joycode
      ? safeLoad(() => loadRolloutSessions('joycode', paths.joycodeHome))
      : Promise.resolve({ sessions: [], error: null }),
  ]);

  const claude = claudeResult.sessions;
  const codex = codexResult.sessions;
  const orca = orcaResult.sessions;

  const codexById = new Map(codex.map((session) => [session.sessionId, session]));

  // Orca sessions may own a Codex thread. Prefer the richest Orca record and
  // merge the Codex metadata (branch, repo URL, cwd) into it.
  const orcaByLink = new Map();
  const orcaStandalone = [];
  for (const session of orca) {
    if (!session.linkedCodexId) {
      orcaStandalone.push(session);
      continue;
    }
    const previous = orcaByLink.get(session.linkedCodexId);
    if (!previous || timeValue(session.updatedAt) > timeValue(previous.updatedAt)) {
      orcaByLink.set(session.linkedCodexId, session);
    }
  }

  const consumedCodex = new Set();
  const merged = [];
  for (const orcaSession of orcaByLink.values()) {
    const codexSession = codexById.get(orcaSession.linkedCodexId);
    if (!codexSession) {
      merged.push(orcaSession);
      continue;
    }
    consumedCodex.add(codexSession.sessionId);
    const createdAt =
      timeValue(orcaSession.createdAt) && timeValue(codexSession.createdAt)
        ? timeValue(orcaSession.createdAt) <= timeValue(codexSession.createdAt)
          ? orcaSession.createdAt
          : codexSession.createdAt
        : orcaSession.createdAt || codexSession.createdAt;
    const updatedAt =
      timeValue(orcaSession.updatedAt) >= timeValue(codexSession.updatedAt)
        ? orcaSession.updatedAt
        : codexSession.updatedAt;
    merged.push({
      ...codexSession,
      key: `orca:${orcaSession.sessionId}`,
      agent: 'orca',
      provider: orcaSession.provider || codexSession.provider,
      sessionId: orcaSession.sessionId,
      orcaSessionId: orcaSession.sessionId,
      linkedCodexId: codexSession.sessionId,
      title: orcaSession.title || codexSession.title,
      cwd: orcaSession.cwd || codexSession.cwd,
      altCwd: codexSession.cwd && codexSession.cwd !== orcaSession.cwd ? codexSession.cwd : null,
      branch: codexSession.branch || orcaSession.branch || null,
      repositoryUrl: codexSession.repositoryUrl || orcaSession.repositoryUrl || null,
      createdAt,
      updatedAt,
      subagent: false,
      subagentCount: codexSession.subagentCount || 0,
      workspaceKind: orcaSession.workspaceKind || null,
    });
  }
  for (const session of orcaStandalone) merged.push(session);
  for (const session of codex) {
    if (!consumedCodex.has(session.sessionId)) merged.push(session);
  }

  const sessions = [...claude, ...merged, ...joycodeResult.sessions].sort(
    (a, b) => timeValue(b.updatedAt) - timeValue(a.updatedAt),
  );

  return {
    sessions,
    sources: {
      claude: { enabled: flags.claude, loaded: claude.length, error: claudeResult.error },
      codex: { enabled: flags.codex, loaded: codex.length, error: codexResult.error },
      orca: { enabled: flags.orca, loaded: orca.length, error: orcaResult.error },
      joycode: { enabled: flags.joycode, loaded: joycodeResult.sessions.length, error: joycodeResult.error },
    },
  };
}

/* ---------------- attach to repos/worktrees ---------------- */

async function normalizeExistingPath(value) {
  try {
    return await fs.realpath(value);
  } catch {
    return path.resolve(value);
  }
}

function repoMatchesSessionUrl(repo, sessionUrl) {
  if (!sessionUrl) return false;
  const target = remoteToWebUrl(sessionUrl);
  if (!target) return false;
  const wanted = target.toLowerCase().replace(/\/+$/, '');
  for (const remote of repo.remotes || []) {
    const web = remoteToWebUrl(remote.url);
    if (web && web.toLowerCase().replace(/\/+$/, '') === wanted) return true;
  }
  return false;
}

function isAncestorPath(parent, child) {
  return child === parent || child.startsWith(parent + path.sep);
}

function findWorktreeForBranch(repo, branch) {
  if (!branch || branch === 'HEAD') return null;
  return (
    repo.worktrees.find((wt) => wt.taskBranch === branch || wt.branch === branch) || null
  );
}

function sortSessions(list) {
  return [...list].sort((a, b) => timeValue(b.updatedAt) - timeValue(a.updatedAt));
}

/**
 * Attach loaded sessions to worktrees and branches. The git repository is the
 * primary key: cwd is matched to the longest worktree path first, then the
 * session branch is used to pick the right worktree when the agent records the
 * main checkout's cwd (as Codex does). Repos are matched by remote URL as a
 * fallback when the cwd no longer exists.
 */
export async function attachSessions(repos, sessions) {
  for (const repo of repos) {
    repo.sessions = [];
    repo.orphanSessions = [];
    repo.subagentSessions = [];
    repo.subagentCount = 0;
    repo.sessionCount = 0;
    for (const worktree of repo.worktrees) {
      worktree.sessions = [];
      worktree.subagentSessions = [];
      worktree.subagentCount = 0;
    }
    for (const branch of repo.branches) {
      branch.sessions = [];
      branch.subagentSessions = [];
    }
  }

  const worktreeEntries = [];
  for (const repo of repos) {
    for (const worktree of repo.worktrees) {
      worktreeEntries.push({ repo, worktree, path: worktree.path });
    }
  }
  worktreeEntries.sort((a, b) => b.path.length - a.path.length);
  const reposByPath = [...repos].sort((a, b) => b.mainPath.length - a.mainPath.length);

  for (const rawSession of sessions) {
    const session = { ...rawSession };
    delete session.altCwd;
    const candidatePaths = [rawSession.cwd, rawSession.altCwd].filter(Boolean);

    let matchedEntry = null;
    let matchedRepo = null;
    let matchedPath = null;

    for (const candidate of candidatePaths) {
      const normalized = await normalizeExistingPath(candidate);
      const entry = worktreeEntries.find((item) => isAncestorPath(item.path, normalized));
      if (entry) {
        matchedEntry = entry;
        matchedRepo = entry.repo;
        matchedPath = normalized;
        break;
      }
      const repo = reposByPath.find((item) => isAncestorPath(item.mainPath, normalized));
      if (repo && !matchedRepo) {
        matchedRepo = repo;
        matchedPath = normalized;
      }
    }

    let worktree = matchedEntry?.worktree || null;
    let repo = matchedRepo;

    if (!repo && session.repositoryUrl) {
      repo = repos.find((item) => repoMatchesSessionUrl(item, session.repositoryUrl)) || null;
      if (repo && session.branch) {
        worktree = findWorktreeForBranch(repo, session.branch);
      }
      if (repo && !worktree) {
        worktree = repo.worktrees.find((item) => item.isMain) || null;
      }
    }

    // Codex records the main checkout as cwd even when it works on a branch
    // checked out in another worktree, so prefer the matching branch worktree.
    if (repo && session.branch && session.branch !== 'HEAD') {
      const target = findWorktreeForBranch(repo, session.branch);
      if (worktree && worktree.isMain) {
        if (target) {
          worktree = target;
        } else {
          const mainBranch = worktree.taskBranch || worktree.branch;
          if (session.branch !== mainBranch) worktree = null;
        }
      } else if (!worktree && target) {
        worktree = target;
      }
    }

    if (!repo) continue;

    session.repoId = repo.id;
    session.worktreePath = worktree?.path || null;
    session.branch = session.branch || worktree?.taskBranch || worktree?.branch || null;
    if (worktree && session.branch && worktree.taskBranch && session.branch !== worktree.taskBranch) {
      // Keep path-based attribution but expose the branch the agent recorded.
      session.branchFromSession = true;
    }
    delete session.altCwd;

    if (session.subagent) {
      if (worktree) {
        worktree.subagentCount += 1;
        worktree.subagentSessions.push(session);
      }
      repo.subagentSessions.push(session);
      repo.subagentCount += 1;
      continue;
    }

    repo.sessions.push(session);
    if (worktree) worktree.sessions.push(session);
    else repo.orphanSessions.push(session);
    if (session.subagentCount > 0) {
      if (worktree) worktree.subagentCount += session.subagentCount;
      repo.subagentCount += session.subagentCount;
    }
  }

  for (const repo of repos) {
    repo.sessions = sortSessions(repo.sessions);
    repo.orphanSessions = sortSessions(repo.orphanSessions);
    repo.subagentSessions = sortSessions(repo.subagentSessions);
    repo.sessionCount = repo.sessions.length;
    for (const worktree of repo.worktrees) {
      worktree.sessions = sortSessions(worktree.sessions);
      worktree.subagentSessions = sortSessions(worktree.subagentSessions);
    }
    for (const branch of repo.branches) {
      const worktree =
        repo.worktrees.find(
          (item) => item.taskBranch === branch.name || item.branch === branch.name,
        ) || null;
      branch.sessions = worktree
        ? [...worktree.sessions]
        : repo.orphanSessions.filter((session) => session.branch === branch.name);
      branch.subagentSessions = worktree
        ? [...worktree.subagentSessions]
        : repo.subagentSessions.filter((session) => session.branch === branch.name);
    }
  }

  const byAgent = {};
  let matched = 0;
  let subagents = 0;
  for (const repo of repos) {
    for (const session of repo.sessions) {
      byAgent[session.agent] = (byAgent[session.agent] || 0) + 1;
      matched += 1;
    }
    subagents += repo.subagentCount || 0;
  }
  return { matched, byAgent, subagents };
}
