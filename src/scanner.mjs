import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  runGit,
  gitError,
  parseWorktreeList,
  parseRemotes,
  remoteToWebUrl,
  webProvider,
  mapLimit,
} from './git.mjs';

const IGNORE_DIRS = new Set([
  'node_modules',
  'Library',
  'Applications',
  'Music',
  'Movies',
  'Pictures',
  'Public',
  '.Trash',
  '.cache',
  '.npm',
  '.pnpm-store',
  '.yarn',
  '.gradle',
  '.m2',
  'target',
  'dist',
  'build',
  'vendor',
  'Pods',
  'DerivedData',
  'Caches',
  '.venv',
  'venv',
  'env',
  '__pycache__',
  '.idea',
  '.vscode',
  '.next',
  '.nuxt',
  'coverage',
  '.turbo',
  'site-packages',
  '.Spotlight-V100',
  '.fseventsd',
  '.DocumentRevisions-V100',
  '.TemporaryItems',
  '.vol',
]);

const MAX_DIRS = 80000;

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function realpathOr(p) {
  try {
    return await fs.realpath(p);
  } catch {
    return p;
  }
}

async function findGitDirs(roots, { maxDepth = 6 } = {}) {
  const found = [];
  const seen = new Set();
  let visited = 0;

  for (const rawRoot of roots) {
    let root;
    try {
      root = await fs.realpath(rawRoot);
      const st = await fs.stat(root);
      if (!st.isDirectory()) continue;
    } catch {
      continue;
    }
    const queue = [{ dir: root, depth: 0 }];
    for (let q = 0; q < queue.length; q++) {
      const { dir, depth } = queue[q];
      if (seen.has(dir)) continue;
      seen.add(dir);
      if (visited++ > MAX_DIRS) return found;

      if (await pathExists(path.join(dir, '.git'))) {
        // A `.git` entry is not enough to call this a repository: some tools
        // create plain `.git` folders (e.g. `~/.git/ai`), or a broken repo
        // can be left behind. Only stop descending when git agrees it is a
        // repository, otherwise keep walking into subdirectories.
        const probe = await runGit(['-C', dir, 'rev-parse', '--git-common-dir'], {
          timeout: 5000,
        });
        if (probe.ok && probe.stdout.trim()) {
          found.push(dir);
          // No need to descend into a repository; nested worktrees are read via
          // `git worktree list` and submodules are intentionally ignored.
          continue;
        }
      }
      if (depth >= maxDepth) continue;

      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.')) continue;
        if (IGNORE_DIRS.has(entry.name)) continue;
        queue.push({ dir: path.join(dir, entry.name), depth: depth + 1 });
      }
    }
  }
  return found;
}

async function resolveCandidate(dir) {
  const [commonRes, superRes] = await Promise.all([
    runGit(['-C', dir, 'rev-parse', '--git-common-dir'], { timeout: 10000 }),
    runGit(['-C', dir, 'rev-parse', '--show-superproject-working-tree'], { timeout: 10000 }),
  ]);
  if (!commonRes.ok) return null;
  if (superRes.ok && superRes.stdout.trim()) return null; // submodule
  let common = commonRes.stdout.trim();
  if (!common) return null;
  if (!path.isAbsolute(common)) common = path.resolve(dir, common);
  common = await realpathOr(common);
  return { dir, commonDir: common };
}

export async function discoverRepos(config) {
  const roots = (config.roots || []).map((r) => path.resolve(r));
  const candidateSet = new Set();

  for (const root of roots) {
    const top = await runGit(['-C', root, 'rev-parse', '--show-toplevel'], { timeout: 8000 });
    if (top.ok && top.stdout.trim()) candidateSet.add(await realpathOr(top.stdout.trim()));
  }

  const walked = await findGitDirs(roots, { maxDepth: Number(config.maxDepth) || 6 });
  for (const dir of walked) candidateSet.add(dir);

  const resolved = await mapLimit([...candidateSet], 8, resolveCandidate);
  const groups = new Map();
  for (const item of resolved) {
    if (!item) continue;
    if (!groups.has(item.commonDir)) groups.set(item.commonDir, []);
    groups.get(item.commonDir).push(item);
  }

  const metas = (
    await mapLimit([...groups.entries()], 8, async ([commonDir, items]) => {
      const rep = items[0].dir;
      const listRes = await runGit(['-C', rep, 'worktree', 'list', '--porcelain'], { timeout: 15000 });
      if (!listRes.ok) return null;
      const entries = parseWorktreeList(listRes.stdout);
      if (!entries.length) return null;
      const mainEntry = entries[0];
      const mainPath = await realpathOr(mainEntry.path);
      const bare = Boolean(mainEntry.bare);
      let name = path.basename(mainPath.replace(/\/+$/, ''));
      if (bare) name = path.basename(commonDir.replace(/\/+$/, '')).replace(/\.git$/, '');
      if (!name || name === '.git') name = path.basename(path.dirname(commonDir));
      return {
        id: crypto.createHash('sha1').update(commonDir).digest('hex').slice(0, 12),
        name,
        mainPath,
        commonDir,
        bare,
      };
    })
  ).filter(Boolean);

  metas.sort((a, b) => a.name.localeCompare(b.name) || a.mainPath.localeCompare(b.mainPath));
  return metas;
}

function normalizeBaseRef(ref) {
  return String(ref || '')
    .replace(/^refs\/heads\//, '')
    .replace(/^refs\/remotes\//, '');
}

function parseStatus(text) {
  const result = { dirty: false, staged: 0, modified: 0, untracked: 0, conflicts: 0 };
  for (const line of String(text || '').split('\n')) {
    if (!line || line.startsWith('##')) continue;
    if (line.startsWith('??')) {
      result.untracked++;
      continue;
    }
    const x = line[0];
    const y = line[1];
    const unmerged =
      x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D');
    if (unmerged) result.conflicts++;
    else {
      if (x !== ' ') result.staged++;
      if (y !== ' ') result.modified++;
    }
  }
  result.dirty = result.staged + result.modified + result.untracked + result.conflicts > 0;
  return result;
}

async function detectInProgress(worktreePath) {
  const gd = await runGit(['-C', worktreePath, 'rev-parse', '--absolute-git-dir'], { timeout: 8000 });
  if (!gd.ok) return null;
  const gitDir = gd.stdout.trim();
  const check = async (name) => {
    try {
      await fs.access(path.join(gitDir, name));
      return true;
    } catch {
      return false;
    }
  };
  const rebaseHeadName = async () => {
    for (const name of ['rebase-merge/head-name', 'rebase-apply/head-name']) {
      try {
        const text = (await fs.readFile(path.join(gitDir, name), 'utf8')).trim();
        const match = text.match(/^refs\/heads\/(.+)$/);
        if (match) return match[1];
      } catch {
        /* try next */
      }
    }
    return null;
  };
  if ((await check('rebase-merge')) || (await check('rebase-apply'))) {
    return { kind: 'rebase', branch: await rebaseHeadName() };
  }
  if (await check('MERGE_HEAD')) return { kind: 'merge', branch: null };
  if (await check('CHERRY_PICK_HEAD')) return { kind: 'cherry-pick', branch: null };
  if (await check('REVERT_HEAD')) return { kind: 'revert', branch: null };
  if (await check('BISECT_LOG')) return { kind: 'bisect', branch: null };
  return null;
}

async function readLastCommit(repo, sha) {
  if (!sha || /^0+$/.test(sha)) return null;
  const res = await runGit(
    ['--git-dir', repo.commonDir, 'log', '-1', '--format=%H%x00%h%x00%s%x00%an%x00%aI', sha],
    { timeout: 15000 },
  );
  if (!res.ok) return null;
  const parts = res.stdout.trim().split('\0');
  if (parts.length < 5) return null;
  return { sha: parts[0], short: parts[1], subject: parts[2], author: parts[3], date: parts[4] };
}

async function refExists(repo, ref) {
  const res = await runGit(
    ['--git-dir', repo.commonDir, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
    { timeout: 8000 },
  );
  return res.ok;
}

async function chooseBase(repo, store, localNames) {
  const override = store?.config?.baseOverrides?.[repo.id];
  if (override && (await refExists(repo, override))) {
    const display = normalizeBaseRef(override);
    return {
      baseRef: display,
      baseBranch: localNames.includes(display) ? display : null,
      baseSource: 'override',
    };
  }

  const sym = await runGit(
    ['--git-dir', repo.commonDir, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'],
    { timeout: 8000 },
  );
  if (sym.ok && sym.stdout.trim()) {
    const remoteShort = normalizeBaseRef(sym.stdout.trim());
    const localName = remoteShort.replace(/^origin\//, '');
    if (localNames.includes(localName)) {
      return { baseRef: localName, baseBranch: localName, baseSource: 'auto' };
    }
    return { baseRef: remoteShort, baseBranch: null, baseSource: 'auto' };
  }
  for (const candidate of ['main', 'master']) {
    if (localNames.includes(candidate)) {
      return { baseRef: candidate, baseBranch: candidate, baseSource: 'auto' };
    }
  }
  const listRes = await runGit(
    ['--git-dir', repo.commonDir, 'worktree', 'list', '--porcelain'],
    { timeout: 12000 },
  );
  if (listRes.ok) {
    const main = parseWorktreeList(listRes.stdout)[0];
    if (main?.branch && localNames.includes(main.branch)) {
      return { baseRef: main.branch, baseBranch: main.branch, baseSource: 'auto' };
    }
  }
  if (localNames.length) {
    return { baseRef: localNames[0], baseBranch: localNames[0], baseSource: 'auto' };
  }
  return { baseRef: null, baseBranch: null, baseSource: 'auto' };
}

export async function scanRepo(meta, store) {
  const repo = {
    ...meta,
    protected: false,
    worktrees: [],
    branches: [],
    remotes: [],
    webUrl: null,
    provider: null,
    baseRef: null,
    baseBranch: null,
    baseSource: 'auto',
    baseWorktreePath: null,
    error: null,
    counts: {
      worktrees: 0,
      branches: 0,
      active: 0,
      merged: 0,
      dirty: 0,
      conflicts: 0,
      deliveries: 0,
    },
  };

  try {
    const repoGit = (args, opts = {}) =>
      runGit(['--git-dir', repo.commonDir, ...args], { timeout: 30000, ...opts });

    const [wlRes, remotesRes, localRes] = await Promise.all([
      repoGit(['worktree', 'list', '--porcelain'], { timeout: 20000 }),
      repoGit(['remote', '-v'], { timeout: 10000 }),
      repoGit(['for-each-ref', '--format=%(refname:short)', 'refs/heads'], { timeout: 15000 }),
    ]);
    if (!wlRes.ok) throw new Error(gitError(wlRes, '无法读取 worktree 列表'));

    const localNames = localRes.ok
      ? localRes.stdout
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const base = await chooseBase(repo, store, localNames);
    repo.baseRef = base.baseRef;
    repo.baseBranch = base.baseBranch;
    repo.baseSource = base.baseSource;

    repo.remotes = remotesRes.ok ? parseRemotes(remotesRes.stdout) : [];
    const originRemote = repo.remotes.find((r) => r.name === 'origin') || repo.remotes[0] || null;
    repo.webUrl = remoteToWebUrl(originRemote?.url || null);
    repo.provider = webProvider(repo.webUrl);

    // ---- worktrees (basic facts) ----
    const entries = parseWorktreeList(wlRes.stdout);
    const worktrees = await mapLimit(entries, 4, async (entry, index) => {
      const realPath = await realpathOr(entry.path);
      const isMain = index === 0;
      const exists = await pathExists(realPath);
      const wt = {
        path: realPath,
        rawPath: entry.path,
        name: isMain ? '主工作区' : path.basename(realPath) || realPath,
        isMain,
        branch: entry.branch || null,
        taskBranch: entry.branch || null,
        rebaseBranch: null,
        sha: entry.head || null,
        detached: Boolean(entry.detached) || !entry.branch,
        bare: Boolean(entry.bare),
        locked: entry.locked || null,
        prunable: entry.prunable || null,
        exists,
        dirty: false,
        staged: 0,
        modified: 0,
        untracked: 0,
        conflicts: 0,
        statusError: null,
        inProgress: null,
        lastCommit: null,
        ahead: null,
        behind: null,
        merged: false,
        patchMerged: null,
        delivery: null,
        recentCommits: [],
      };

      if (exists && !wt.bare) {
        const statusRes = await runGit(
          ['-C', realPath, 'status', '--porcelain=v1', '--branch', '--untracked-files=normal'],
          { timeout: 30000 },
        );
        if (statusRes.ok) {
          Object.assign(wt, parseStatus(statusRes.stdout));
        } else {
          wt.statusError = gitError(statusRes, 'git status failed');
        }
        const progress = await detectInProgress(realPath);
        wt.inProgress = progress?.kind || null;
        wt.rebaseBranch = progress?.branch || null;
        wt.lastCommit = await readLastCommit(repo, wt.sha);
      }
      return wt;
    });

    // ---- branches ----
    let branches = [];
    if (repo.baseRef) {
      const fmt = [
        '%(objectname)',
        '%(refname:short)',
        '%(upstream:short)',
        '%(committerdate:iso8601)',
        `%(ahead-behind:${repo.baseRef})`,
        '%(contents:subject)',
        '%(authorname)',
      ].join('%00');
      const brRes = await repoGit(['for-each-ref', `--format=${fmt}`, 'refs/heads'], {
        timeout: 20000,
      });
      if (brRes.ok) {
        branches = brRes.stdout
          .split('\n')
          .filter(Boolean)
          .map((line) => {
            const p = line.split('\0');
            const [sha, name, upstream, date, aheadBehind, subject, author] = p;
            const [aheadRaw = '0', behindRaw = '0'] = String(aheadBehind || '0 0')
              .trim()
              .split(/\s+/);
            const ahead = Number(aheadRaw) || 0;
            const behind = Number(behindRaw) || 0;
            const isBase = name === repo.baseBranch;
            return {
              name,
              sha,
              upstream: upstream || null,
              date: date || null,
              subject: subject || '',
              author: author || '',
              ahead,
              behind,
              isBase,
              merged: !isBase && ahead === 0,
              patchMerged: null,
              checkedOutIn: [],
              delivery: null,
              rawDelivery: null,
              recentCommits: [],
            };
          });
      }
    }

    const branchMap = new Map(branches.map((b) => [b.name, b]));
    for (const wt of worktrees) {
      wt.taskBranch =
        wt.branch || (wt.inProgress === 'rebase' && wt.rebaseBranch ? wt.rebaseBranch : null);
      if (wt.taskBranch && branchMap.has(wt.taskBranch)) {
        branchMap.get(wt.taskBranch).checkedOutIn.push(wt.path);
      }
    }

    // ---- patch-equivalent and recent commits (bounded work) ----
    const deliveryStore = store?.deliveries?.[repo.id] || {};
    const candidates = branches
      .filter((b) => !b.merged && b.ahead > 0)
      .sort((a, b) => {
        const ac = a.checkedOutIn.length ? 0 : 1;
        const bc = b.checkedOutIn.length ? 0 : 1;
        return ac - bc || b.ahead - a.ahead;
      });
    const patchCandidates = candidates.slice(0, 40);
    const commitCandidates = branches
      .filter((b) => b.ahead > 0 || b.checkedOutIn.length)
      .sort((a, b) => {
        const ac = a.checkedOutIn.length ? 0 : 1;
        const bc = b.checkedOutIn.length ? 0 : 1;
        return ac - bc || b.ahead - a.ahead;
      })
      .slice(0, 40);

    await mapLimit(patchCandidates, 4, async (branch) => {
      const res = await repoGit(['cherry', repo.baseRef, branch.name], { timeout: 20000 });
      if (!res.ok) return;
      const lines = res.stdout.split('\n').filter(Boolean);
      branch.patchMerged = lines.length > 0 && lines.every((l) => l.startsWith('-'));
    });

    await mapLimit(commitCandidates, 4, async (branch) => {
      const res = await repoGit(
        [
          'log',
          `${repo.baseRef}..${branch.name}`,
          '-n',
          '8',
          '--format=%H%x00%h%x00%s%x00%an%x00%aI',
        ],
        { timeout: 20000 },
      );
      if (!res.ok) return;
      branch.recentCommits = res.stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [sha, short, subject, author, date] = line.split('\0');
          return { sha, short, subject, author, date };
        });
    });

    // ---- delivery + effective state ----
    for (const branch of branches) {
      const rec = deliveryStore[branch.name] || null;
      branch.rawDelivery = rec;
      const effectiveMerged = branch.merged || branch.patchMerged === true;
      if (effectiveMerged) {
        branch.merged = true;
        branch.delivery = {
          status: 'merged',
          mrUrl: rec?.mrUrl || null,
          note: rec?.note || null,
          updatedAt: rec?.updatedAt || null,
          auto: true,
        };
      } else {
        branch.delivery = rec
          ? { ...rec, auto: false }
          : { status: 'none', mrUrl: null, note: null, updatedAt: null, auto: false };
      }
      delete branch.rawDelivery;
    }

    // ---- attach branch info to worktrees ----
    for (const wt of worktrees) {
      const branch = wt.taskBranch ? branchMap.get(wt.taskBranch) : null;
      if (branch) {
        wt.ahead = branch.ahead;
        wt.behind = branch.behind;
        wt.merged = branch.merged;
        wt.patchMerged = branch.patchMerged;
        wt.delivery = branch.delivery;
        wt.recentCommits = branch.recentCommits;
        if (!wt.lastCommit) wt.lastCommit = await readLastCommit(repo, wt.sha);
      } else if (wt.sha && wt.ahead === null && repo.baseRef) {
        const countRes = await repoGit(
          ['rev-list', '--left-right', '--count', `${repo.baseRef}...${wt.sha}`],
          { timeout: 15000 },
        );
        if (countRes.ok) {
          const [left, right] = countRes.stdout.trim().split(/\s+/).map(Number);
          wt.behind = left || 0;
          wt.ahead = right || 0;
          wt.merged = wt.ahead === 0;
        }
        if (wt.recentCommits.length === 0 && repo.baseRef) {
          const logRes = await repoGit(
            [
              'log',
              `${repo.baseRef}..${wt.sha}`,
              '-n',
              '8',
              '--format=%H%x00%h%x00%s%x00%an%x00%aI',
            ],
            { timeout: 20000 },
          );
          if (logRes.ok) {
            wt.recentCommits = logRes.stdout
              .split('\n')
              .filter(Boolean)
              .map((line) => {
                const [sha, short, subject, author, date] = line.split('\0');
                return { sha, short, subject, author, date };
              });
          }
        }
        if (wt.lastCommit === null) wt.lastCommit = await readLastCommit(repo, wt.sha);
      }
    }

    // base worktree preference: the main worktree if it holds the base branch
    const baseWt = worktrees.find((wt) => wt.isMain && wt.branch === repo.baseBranch);
    const anyBaseWt = worktrees.find((wt) => wt.branch === repo.baseBranch);
    repo.baseWorktreePath = (baseWt || anyBaseWt)?.path || null;

    const mergedUncleaned = branches.filter(
      (b) => !b.isBase && (b.merged || b.patchMerged === true),
    );
    const dirtyWorktrees = worktrees.filter((wt) => wt.dirty);
    const conflictWorktrees = worktrees.filter(
      (wt) => wt.inProgress || wt.conflicts > 0 || wt.statusError,
    );
    const prunableWorktrees = worktrees.filter((wt) => wt.prunable || !wt.exists);

    repo.worktrees = worktrees;
    repo.branches = branches;
    repo.counts = {
      worktrees: worktrees.length,
      branches: branches.length,
      active: branches.filter((b) => !b.isBase && !b.merged && b.ahead > 0).length,
      merged: mergedUncleaned.length,
      dirty: dirtyWorktrees.length,
      conflicts: conflictWorktrees.length,
      prunable: prunableWorktrees.length,
      deliveries: branches.filter((b) => ['ready', 'delivered'].includes(b.delivery?.status)).length,
    };
    repo.attention = {
      mergedBranches: mergedUncleaned.map((b) => b.name),
      dirtyWorktrees: dirtyWorktrees.map((w) => w.path),
      conflictWorktrees: conflictWorktrees.map((w) => w.path),
      prunableWorktrees: prunableWorktrees.map((w) => w.rawPath || w.path),
    };
  } catch (error) {
    repo.error = error?.message || String(error);
  }

  return repo;
}

export async function scanAll(store, metas) {
  const repos = await mapLimit(metas, 4, (meta) => scanRepo(meta, store));
  repos.sort((a, b) => a.name.localeCompare(b.name) || a.mainPath.localeCompare(b.mainPath));
  return { generatedAt: new Date().toISOString(), repos };
}
