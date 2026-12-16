import fs from 'node:fs/promises';
import path from 'node:path';
import { runGit, gitError } from './git.mjs';

export class ActionError extends Error {
  constructor(message, { code = 'INVALID', details = {}, status = 400 } = {}) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

const DELIVERY_STATUSES = new Set(['none', 'ready', 'delivered', 'merged', 'abandoned']);

function repoGit(repo, args, opts = {}) {
  return runGit(['--git-dir', repo.commonDir, ...args], { timeout: 60000, ...opts });
}

function worktreeGit(worktreePath, args, opts = {}) {
  return runGit(['-C', worktreePath, ...args], { timeout: 60000, ...opts });
}

function tail(text, limit = 4000) {
  const value = String(text || '').trim();
  return value.length > limit ? value.slice(-limit) : value;
}

function findBranch(repo, name) {
  const branch = repo.branches.find((b) => b.name === name);
  if (!branch) {
    throw new ActionError(`分支 ${name} 不存在或不在当前扫描结果中`, { code: 'NOT_FOUND' });
  }
  return branch;
}

function findWorktree(repo, worktreePath) {
  const wt = repo.worktrees.find((w) => w.path === worktreePath || w.rawPath === worktreePath);
  if (!wt) {
    throw new ActionError('工作区不存在或不在当前扫描结果中', { code: 'NOT_FOUND' });
  }
  return wt;
}

async function isAncestor(repo, branchName, baseRef) {
  const res = await repoGit(repo, [
    'merge-base',
    '--is-ancestor',
    `refs/heads/${branchName}`,
    baseRef,
  ]);
  return res.ok;
}

async function assertWritableClean(worktreePath, { allowUntracked = true } = {}) {
  const args = ['status', '--porcelain'];
  if (allowUntracked) args.push('--untracked-files=no');
  const res = await worktreeGit(worktreePath, args, { timeout: 30000 });
  if (!res.ok) {
    throw new ActionError(gitError(res, '无法读取工作区状态'), {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr) },
    });
  }
  if (res.stdout.trim()) {
    throw new ActionError('工作区有未提交的已跟踪改动，请先提交或暂存后再操作', {
      code: 'DIRTY',
      details: { status: res.stdout.trim().split('\n').slice(0, 20) },
      status: 409,
    });
  }
}

async function conflictFiles(worktreePath) {
  const res = await worktreeGit(
    worktreePath,
    ['diff', '--name-only', '--diff-filter=U'],
    { timeout: 20000 },
  );
  if (!res.ok) return [];
  return res.stdout
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function detectInProgress(worktreePath) {
  const res = await worktreeGit(worktreePath, ['rev-parse', '--absolute-git-dir'], {
    timeout: 8000,
  });
  if (!res.ok) return null;
  const gitDir = res.stdout.trim();
  const exists = async (name) => {
    try {
      await fs.access(path.join(gitDir, name));
      return true;
    } catch {
      return false;
    }
  };
  if ((await exists('rebase-merge')) || (await exists('rebase-apply'))) return 'rebase';
  if (await exists('MERGE_HEAD')) return 'merge';
  if (await exists('CHERRY_PICK_HEAD')) return 'cherry-pick';
  if (await exists('REVERT_HEAD')) return 'revert';
  return null;
}

async function currentHead(repo, branchName) {
  const res = await repoGit(repo, ['rev-parse', `refs/heads/${branchName}`], { timeout: 10000 });
  return res.ok ? res.stdout.trim() : null;
}

async function listWorktreeBranches(repo) {
  const res = await repoGit(repo, ['worktree', 'list', '--porcelain'], { timeout: 15000 });
  if (!res.ok) return [];
  const result = [];
  let current = null;
  for (const line of res.stdout.split('\n')) {
    if (line.startsWith('worktree ')) {
      current = { path: line.slice(9), branch: null };
      result.push(current);
    } else if (line.startsWith('branch ') && current) {
      current.branch = line.slice(7).replace(/^refs\/heads\//, '');
    } else if (!line.trim()) {
      current = null;
    }
  }
  return result;
}

async function worktreeCommand(repo, args, opts = {}) {
  // Prefer running in the main worktree so git can resolve linked worktree paths.
  if (repo.mainPath) {
    const exists = await runGit(['-C', repo.mainPath, 'rev-parse', '--git-dir'], {
      timeout: 8000,
    });
    if (exists.ok) return runGit(['-C', repo.mainPath, ...args], { timeout: 60000, ...opts });
  }
  return repoGit(repo, args, opts);
}

export async function performAction({ store, repo, payload }) {
  if (!repo) throw new ActionError('项目不存在', { code: 'NOT_FOUND', status: 404 });
  if (repo.error) {
    throw new ActionError(`项目当前不可用：${repo.error}`, { code: 'GIT_FAILED' });
  }
  if (repo.bare) {
    throw new ActionError('裸仓库不支持工作区操作', { code: 'REFUSED' });
  }

  const action = payload?.action;

  switch (action) {
    case 'setBase':
      return setBase(store, repo, payload);
    case 'fetch':
      return fetchRemote(repo);
    case 'cleanup':
      return cleanupWorktree(store, repo, payload);
    case 'rebase':
      return rebaseBranch(repo, payload);
    case 'merge':
      return mergeBranch(repo, payload);
    case 'abort':
      return abortOperation(repo, payload);
    case 'delivery.set':
      return setDelivery(store, repo, payload);
    case 'delivery.push':
      return pushBranch(repo, payload);
    default:
      throw new ActionError(`未知操作：${action}`, { code: 'INVALID' });
  }
}

async function setBase(store, repo, payload) {
  const base = typeof payload.base === 'string' ? payload.base.trim() : '';
  if (!base) {
    delete store.config.baseOverrides[repo.id];
    return { ok: true, message: '已恢复自动识别主干分支', target: '主干' };
  }
  const res = await repoGit(repo, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  if (!res.ok) {
    throw new ActionError(`无法解析分支 ${base}`, { code: 'NOT_FOUND' });
  }
  const localExists = repo.branches.some((b) => b.name === base);
  store.config.baseOverrides[repo.id] = base;
  return {
    ok: true,
    message: `已将主干关系基准设为 ${base}${localExists ? '' : '（远端引用）'}`,
    target: base,
  };
}

async function fetchRemote(repo) {
  if (!repo.remotes.length) {
    throw new ActionError('该仓库没有配置远端', { code: 'REFUSED' });
  }
  const res = await repoGit(repo, ['fetch', '--prune', '--all'], { timeout: 180000 });
  if (!res.ok) {
    throw new ActionError('拉取远端失败，请检查网络或登录态', {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr || res.stdout) },
    });
  }
  return {
    ok: true,
    message: '远端引用已刷新',
    log: tail(res.stderr || res.stdout),
    target: '远端',
  };
}

async function cleanupWorktree(store, repo, payload) {
  const force = payload.force === true;
  const deleteBranch = payload.deleteBranch !== false;
  const deleteWorktree = payload.deleteWorktree !== false;
  const logs = [];
  let targetBranch = payload.branch || null;
  let wt = null;

  // ---- preflight everything before mutating the repository ----
  if (deleteWorktree && payload.worktreePath) {
    wt = findWorktree(repo, payload.worktreePath);
    if (wt.isMain) {
      throw new ActionError('主工作区不能被清理', { code: 'REFUSED' });
    }
    const wtBranch = wt.branch || wt.taskBranch;
    if (wtBranch && wtBranch === repo.baseBranch) {
      throw new ActionError('主干分支所在的工作区不能被清理', { code: 'REFUSED' });
    }
    if (!targetBranch && wtBranch) targetBranch = wtBranch;

    if (wt.exists && !wt.prunable) {
      if (wt.dirty && !force) {
        throw new ActionError('工作区存在未提交改动，需要勾选“强制清理”才能继续', {
          code: 'DIRTY',
          details: { worktreePath: wt.path, status: 'dirty' },
          status: 409,
        });
      }
      if (wt.inProgress && !force) {
        throw new ActionError(`工作区有进行中的 ${wt.inProgress} 操作，需要勾选“强制清理”才能继续`, {
          code: 'IN_PROGRESS',
          details: { worktreePath: wt.path, inProgress: wt.inProgress },
          status: 409,
        });
      }
      if (wt.locked && !force) {
        throw new ActionError('工作区处于锁定状态，需要勾选“强制清理”才能继续', {
          code: 'LOCKED',
          details: { worktreePath: wt.path },
          status: 409,
        });
      }
    }
  }

  let branch = null;
  let ancestor = false;
  if (deleteBranch && targetBranch) {
    branch = findBranch(repo, targetBranch);
    if (branch.isBase) {
      throw new ActionError('不能删除主干分支', { code: 'REFUSED' });
    }
    const stillCheckedOut = repo.worktrees.filter(
      (w) =>
        (w.branch === targetBranch ||
          w.taskBranch === targetBranch ||
          w.rebaseBranch === targetBranch) &&
        w.path !== wt?.path,
    );
    if (stillCheckedOut.length) {
      throw new ActionError(`分支 ${targetBranch} 仍被其他工作区检出，无法删除`, {
        code: 'REFUSED',
        details: { worktrees: stillCheckedOut.map((w) => w.path) },
      });
    }
    ancestor = await isAncestor(repo, targetBranch, repo.baseRef || 'HEAD');
    const patchMerged = branch.patchMerged === true;
    if (!ancestor && !patchMerged && !force) {
      throw new ActionError(
        `分支 ${targetBranch} 尚未合并到主干，需要勾选“强制清理”才能删除`,
        {
          code: 'UNMERGED',
          details: { branch: targetBranch, ahead: branch.ahead },
          status: 409,
        },
      );
    }
  }

  // ---- mutations ----
  if (wt) {
    if (wt.exists && !wt.prunable) {
      const args = ['worktree', 'remove'];
      if (force) args.push('--force');
      args.push(wt.path);
      const res = await worktreeCommand(repo, args);
      if (!res.ok) {
        throw new ActionError('移除工作区失败', {
          code: 'GIT_FAILED',
          details: { log: tail(res.stderr || res.stdout), worktreePath: wt.path },
        });
      }
      logs.push(`已移除工作区 ${wt.name} (${wt.path})`);
    } else {
      const prune = await worktreeCommand(repo, ['worktree', 'prune']);
      if (!prune.ok) {
        throw new ActionError('清理失效工作区记录失败', {
          code: 'GIT_FAILED',
          details: { log: tail(prune.stderr || prune.stdout) },
        });
      }
      logs.push(`已清理失效的工作区记录 ${wt.rawPath || wt.path}`);
    }
  }

  if (branch) {
    const args = ['branch', ancestor ? '-d' : '-D', '--', targetBranch];
    const res = await repoGit(repo, args, { timeout: 20000 });
    if (!res.ok) {
      // `git branch -d` may still refuse a branch that is checked out or not fully merged.
      throw new ActionError('删除分支失败', {
        code: 'GIT_FAILED',
        details: { log: tail(res.stderr || res.stdout), branch: targetBranch },
      });
    }
    logs.push(`已删除分支 ${targetBranch}`);
    if (store.deliveries?.[repo.id]) {
      delete store.deliveries[repo.id][targetBranch];
      if (Object.keys(store.deliveries[repo.id]).length === 0) delete store.deliveries[repo.id];
    }
  }

  await worktreeCommand(repo, ['worktree', 'prune']);

  if (!logs.length) {
    return { ok: true, message: '没有需要清理的内容', log: '', target: '' };
  }
  return {
    ok: true,
    message: logs.join('；'),
    log: tail(logs.join('\n')),
    target: targetBranch || payload.worktreePath || '',
  };
}

async function rebaseBranch(repo, payload) {
  const branchName = payload.branch;
  if (!branchName) throw new ActionError('缺少分支名', { code: 'INVALID' });
  if (!repo.baseRef) throw new ActionError('无法确定主干分支', { code: 'REFUSED' });
  const branch = findBranch(repo, branchName);
  if (branch.isBase) throw new ActionError('主干分支不需要 rebase', { code: 'REFUSED' });
  if (branch.merged) {
    return { ok: true, message: '分支已合入主干，无需 rebase', log: '', target: branchName };
  }
  const target = typeof payload.base === 'string' && payload.base ? payload.base : repo.baseRef;
  if (!(await repoGit(repo, ['rev-parse', '--verify', '--quiet', `${target}^{commit}`])).ok) {
    throw new ActionError(`无法解析目标分支 ${target}`, { code: 'NOT_FOUND' });
  }
  const wt = repo.worktrees.find(
    (w) =>
      (w.branch === branchName ||
        w.taskBranch === branchName ||
        w.rebaseBranch === branchName) &&
      w.exists,
  );
  if (!wt) {
    throw new ActionError('该分支未在任何工作区检出，无法执行 rebase', {
      code: 'REFUSED',
      details: { branch: branchName },
    });
  }
  if (wt.inProgress) {
    throw new ActionError(`工作区有进行中的 ${wt.inProgress} 操作，请先处理或中止`, {
      code: 'IN_PROGRESS',
      details: { worktreePath: wt.path, inProgress: wt.inProgress },
      status: 409,
    });
  }
  await assertWritableClean(wt.path);

  const res = await worktreeGit(wt.path, ['rebase', target], { timeout: 180000 });
  if (!res.ok) {
    const conflicts = await conflictFiles(wt.path);
    const inProgress = await detectInProgress(wt.path);
    if (conflicts.length || inProgress === 'rebase') {
      throw new ActionError(
        conflicts.length
          ? `rebase 产生冲突（${conflicts.length} 个文件），已保留现场`
          : 'rebase 失败，请查看日志',
        {
          code: conflicts.length ? 'CONFLICT' : 'GIT_FAILED',
          details: {
            conflicts,
            worktreePath: wt.path,
            branch: branchName,
            needsAbort: true,
            inProgress: 'rebase',
            log: tail(res.stderr || res.stdout),
          },
          status: 409,
        },
      );
    }
    throw new ActionError('rebase 失败', {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr || res.stdout), worktreePath: wt.path },
    });
  }

  const head = await currentHead(repo, branchName);
  return {
    ok: true,
    message: `已将 ${branchName} rebase 到 ${target}${head ? `（${head.slice(0, 7)}）` : ''}`,
    log: tail(res.stderr || res.stdout),
    target: branchName,
  };
}

async function mergeBranch(repo, payload) {
  const branchName = payload.branch;
  if (!branchName) throw new ActionError('缺少分支名', { code: 'INVALID' });
  const targetBase = payload.base || repo.baseBranch;
  if (!targetBase) {
    throw new ActionError(
      '主干分支未在本地检出，无法直接合并；请先创建或检出主干分支',
      { code: 'REFUSED' },
    );
  }
  if (branchName === targetBase) {
    throw new ActionError('不能把主干合并到自己', { code: 'REFUSED' });
  }
  const branch = findBranch(repo, branchName);
  const baseWt = repo.worktrees.find(
    (w) => (w.branch === targetBase || w.taskBranch === targetBase) && w.exists,
  );
  if (!baseWt) {
    throw new ActionError(`主干分支 ${targetBase} 未在任何工作区检出`, {
      code: 'REFUSED',
      details: { base: targetBase },
    });
  }
  if (baseWt.inProgress) {
    throw new ActionError(`主干工作区有进行中的 ${baseWt.inProgress} 操作，请先中止`, {
      code: 'IN_PROGRESS',
      details: { worktreePath: baseWt.path, inProgress: baseWt.inProgress },
      status: 409,
    });
  }
  if (branch.merged) {
    return {
      ok: true,
      message: `分支 ${branchName} 已合入 ${targetBase}，无需重复合并`,
      log: '',
      target: branchName,
    };
  }
  const ancestor = await isAncestor(repo, branchName, `refs/heads/${targetBase}`);
  if (ancestor) {
    return {
      ok: true,
      message: `分支 ${branchName} 已合入 ${targetBase}`,
      log: '',
      target: branchName,
    };
  }
  await assertWritableClean(baseWt.path);

  const res = await worktreeGit(
    baseWt.path,
    ['merge', '--no-ff', '--no-edit', branchName],
    { timeout: 180000 },
  );
  if (!res.ok) {
    const conflicts = await conflictFiles(baseWt.path);
    if (conflicts.length) {
      throw new ActionError(
        `合并产生冲突（${conflicts.length} 个文件），已保留现场`,
        {
          code: 'CONFLICT',
          details: {
            conflicts,
            worktreePath: baseWt.path,
            branch: branchName,
            needsAbort: true,
            inProgress: 'merge',
            log: tail(res.stderr || res.stdout),
          },
          status: 409,
        },
      );
    }
    throw new ActionError('合并失败', {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr || res.stdout), worktreePath: baseWt.path },
    });
  }

  return {
    ok: true,
    message: `已将 ${branchName} 合并到 ${targetBase}`,
    log: tail(res.stdout || res.stderr),
    target: branchName,
  };
}

async function abortOperation(repo, payload) {
  const worktreePath = payload.worktreePath;
  if (!worktreePath) throw new ActionError('缺少工作区路径', { code: 'INVALID' });
  const wt = findWorktree(repo, worktreePath);
  if (!wt.exists) throw new ActionError('工作区目录不存在', { code: 'NOT_FOUND' });
  const kind = payload.kind || wt.inProgress;
  if (!kind || !['rebase', 'merge'].includes(kind)) {
    throw new ActionError('没有可中止的 rebase 或 merge 操作', { code: 'INVALID' });
  }
  const res = await worktreeGit(wt.path, [kind, '--abort'], { timeout: 60000 });
  if (!res.ok) {
    throw new ActionError(`中止 ${kind} 失败`, {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr || res.stdout), worktreePath: wt.path },
    });
  }
  return {
    ok: true,
    message: `已中止 ${kind} 操作，工作区恢复到操作前状态`,
    log: tail(res.stderr || res.stdout),
    target: wt.name,
  };
}

function validateMrUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^https?:\/\//i.test(text)) {
    throw new ActionError('MR 链接必须是 http(s) 地址', { code: 'INVALID' });
  }
  return text;
}

async function setDelivery(store, repo, payload) {
  const branchName = payload.branch;
  if (!branchName) throw new ActionError('缺少分支名', { code: 'INVALID' });
  findBranch(repo, branchName);
  const status = String(payload.status || '').trim();
  if (!DELIVERY_STATUSES.has(status)) {
    throw new ActionError(`未知交付状态：${status}`, { code: 'INVALID' });
  }
  store.deliveries[repo.id] ||= {};
  const existing = store.deliveries[repo.id][branchName] || {};
  if (status === 'none') {
    delete store.deliveries[repo.id][branchName];
    if (Object.keys(store.deliveries[repo.id]).length === 0) delete store.deliveries[repo.id];
    return { ok: true, message: `已清除 ${branchName} 的交付记录`, target: branchName };
  }
  const mrUrl = validateMrUrl(payload.mrUrl !== undefined ? payload.mrUrl : existing.mrUrl);
  const note =
    payload.note !== undefined ? String(payload.note || '').slice(0, 500) : existing.note || '';
  store.deliveries[repo.id][branchName] = {
    status,
    mrUrl,
    note,
    updatedAt: new Date().toISOString(),
  };
  const labels = {
    ready: '待交付',
    delivered: '已交付',
    merged: '已合并',
    abandoned: '已放弃',
  };
  return {
    ok: true,
    message: `已将 ${branchName} 标记为${labels[status] || status}`,
    target: branchName,
  };
}

async function pushBranch(repo, payload) {
  const branchName = payload.branch;
  if (!branchName) throw new ActionError('缺少分支名', { code: 'INVALID' });
  findBranch(repo, branchName);
  if (!repo.remotes.length) throw new ActionError('该仓库没有配置远端', { code: 'REFUSED' });
  const remote = payload.remote || (repo.remotes.find((r) => r.name === 'origin')?.name ?? repo.remotes[0].name);
  const args = ['push', '-u', remote, `refs/heads/${branchName}:refs/heads/${branchName}`];
  if (payload.force === true) args.splice(1, 0, '--force-with-lease');
  const res = await repoGit(repo, args, { timeout: 180000 });
  if (!res.ok) {
    throw new ActionError('推送分支失败，请检查网络、权限或远端冲突', {
      code: 'GIT_FAILED',
      details: { log: tail(res.stderr || res.stdout), branch: branchName, remote },
    });
  }
  return {
    ok: true,
    message: `已推送 ${branchName} 到 ${remote}`,
    log: tail(res.stderr || res.stdout),
    target: branchName,
  };
}
