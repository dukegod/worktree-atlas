import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { defaultStore } from '../src/store.mjs';
import { performAction, ActionError } from '../src/operations.mjs';
import { makeRepo, addWorktree, commitFile, cleanupDir, scanRoot, git } from './helpers.mjs';

async function freshRepo(root, store) {
  const { repos } = await scanRoot(root, store);
  assert.equal(repos.length, 1);
  return repos[0];
}

test('cleanup refuses unmerged worktree/branch without force and leaves state intact', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'work\n', 'feature work');
    const store = defaultStore();
    const repo = await freshRepo(root, store);

    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: {
            action: 'cleanup',
            worktreePath: wt,
            branch: 'feature',
            deleteWorktree: true,
            deleteBranch: true,
          },
        }),
      (error) => error instanceof ActionError && error.code === 'UNMERGED',
    );
    assert.equal(fs.existsSync(wt), true, 'worktree must survive a refused cleanup');
    assert.match(git(repoDir, 'branch', '--list', 'feature'), /feature/);

    const result = await performAction({
      store,
      repo,
      payload: {
        action: 'cleanup',
        worktreePath: wt,
        branch: 'feature',
        deleteWorktree: true,
        deleteBranch: true,
        force: true,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(fs.existsSync(wt), false);
    assert.equal(git(repoDir, 'branch', '--list', 'feature'), '');
    assert.doesNotMatch(git(repoDir, 'worktree', 'list', '--porcelain'), /repo-feature/);
  } finally {
    cleanupDir(root);
  }
});

test('cleanup deletes a merged branch and its worktree without force', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'done');
    const wt = addWorktree(repoDir, 'repo-done', 'done');
    const store = defaultStore();
    const repo = await freshRepo(root, store);
    const branch = repo.branches.find((b) => b.name === 'done');
    assert.equal(branch.merged, true);

    const result = await performAction({
      store,
      repo,
      payload: { action: 'cleanup', worktreePath: wt, branch: 'done' },
    });
    assert.equal(result.ok, true);
    assert.equal(fs.existsSync(wt), false);
    assert.equal(git(repoDir, 'branch', '--list', 'done'), '');
  } finally {
    cleanupDir(root);
  }
});

test('cleanup refuses to remove the main worktree or base branch', async () => {
  const { root, repoDir } = makeRepo();
  try {
    const store = defaultStore();
    const repo = await freshRepo(root, store);
    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: { action: 'cleanup', worktreePath: repoDir, branch: 'main' },
        }),
      (error) => error instanceof ActionError && error.code === 'REFUSED',
    );
    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: { action: 'cleanup', deleteWorktree: false, branch: 'main' },
        }),
      (error) => error instanceof ActionError && error.code === 'REFUSED',
    );
    assert.equal(fs.existsSync(repoDir), true);
    assert.match(git(repoDir, 'branch', '--list', 'main'), /main/);
  } finally {
    cleanupDir(root);
  }
});

test('cleanup deletes a squash-merged branch (patch-equivalent) without force', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'squashed');
    const wt = addWorktree(repoDir, 'repo-squashed', 'squashed');
    commitFile(wt, 'squashed.txt', 'content\n', 'add squashed file');
    git(repoDir, 'merge', '--squash', 'squashed');
    git(repoDir, 'commit', '-qm', 'squash merge');

    const store = defaultStore();
    const repo = await freshRepo(root, store);
    const branch = repo.branches.find((b) => b.name === 'squashed');
    assert.equal(branch.patchMerged, true);

    const result = await performAction({
      store,
      repo,
      payload: { action: 'cleanup', worktreePath: wt, branch: 'squashed' },
    });
    assert.equal(result.ok, true);
    assert.equal(fs.existsSync(wt), false);
    assert.equal(git(repoDir, 'branch', '--list', 'squashed'), '');
  } finally {
    cleanupDir(root);
  }
});

test('rebase moves a feature worktree on top of an advanced base', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'feature\n', 'feature work');
    commitFile(repoDir, 'main.txt', 'main\n', 'advance main');

    const store = defaultStore();
    let repo = await freshRepo(root, store);
    let branch = repo.branches.find((b) => b.name === 'feature');
    assert.equal(branch.ahead, 1);
    assert.equal(branch.behind, 1);

    const result = await performAction({
      store,
      repo,
      payload: { action: 'rebase', branch: 'feature' },
    });
    assert.equal(result.ok, true);

    repo = await freshRepo(root, store);
    branch = repo.branches.find((b) => b.name === 'feature');
    assert.equal(branch.ahead, 1);
    assert.equal(branch.behind, 0);
    assert.equal(fs.existsSync(path.join(wt, 'main.txt')), true, 'feature includes main changes');
    assert.equal(fs.existsSync(path.join(wt, 'feature.txt')), true);
    assert.match(git(wt, 'log', '-1', '--format=%s'), /feature work/);
  } finally {
    cleanupDir(root);
  }
});

test('rebase conflict is reported and can be aborted', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'README.md', 'feature version\n', 'feature changes readme');
    commitFile(repoDir, 'README.md', 'main version\n', 'main changes readme');

    const store = defaultStore();
    let repo = await freshRepo(root, store);
    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: { action: 'rebase', branch: 'feature' },
        }),
      (error) =>
        error instanceof ActionError &&
        error.code === 'CONFLICT' &&
        error.details.conflicts.includes('README.md') &&
        error.details.needsAbort === true,
    );

    repo = await freshRepo(root, store);
    const wtState = repo.worktrees.find((w) => w.path === wt);
    assert.equal(wtState.inProgress, 'rebase');
    assert.equal(wtState.taskBranch, 'feature', 'worktree stays associated with its branch');
    assert.equal(wtState.rebaseBranch, 'feature');
    assert.equal(
      repo.branches.find((b) => b.name === 'feature').checkedOutIn.length,
      1,
      'branch still reports the conflicted worktree',
    );

    const abortResult = await performAction({
      store,
      repo,
      payload: { action: 'abort', worktreePath: wt, kind: 'rebase' },
    });
    assert.equal(abortResult.ok, true);

    repo = await freshRepo(root, store);
    assert.equal(repo.worktrees.find((w) => w.path === wt).inProgress, null);
    assert.match(git(wt, 'log', '-1', '--format=%s'), /feature changes readme/);
    assert.equal(git(wt, 'status', '--porcelain'), '');
  } finally {
    cleanupDir(root);
  }
});

test('merge brings a feature branch into the checked-out base branch', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'feature\n', 'feature work');

    const store = defaultStore();
    const repo = await freshRepo(root, store);
    const result = await performAction({
      store,
      repo,
      payload: { action: 'merge', branch: 'feature' },
    });
    assert.equal(result.ok, true);

    const after = await freshRepo(root, store);
    const branch = after.branches.find((b) => b.name === 'feature');
    assert.equal(branch.merged, true);
    assert.equal(fs.existsSync(path.join(repoDir, 'feature.txt')), true);
  } finally {
    cleanupDir(root);
  }
});

test('merge refuses a dirty base worktree', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'feature\n', 'feature work');
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# dirty\n');

    const store = defaultStore();
    const repo = await freshRepo(root, store);
    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: { action: 'merge', branch: 'feature' },
        }),
      (error) => error instanceof ActionError && error.code === 'DIRTY',
    );
  } finally {
    cleanupDir(root);
  }
});

test('delivery records persist and validate MR URLs', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'feature\n', 'feature work');
    const store = defaultStore();
    let repo = await freshRepo(root, store);

    let result = await performAction({
      store,
      repo,
      payload: {
        action: 'delivery.set',
        branch: 'feature',
        status: 'ready',
        mrUrl: 'https://example.com/mr/1',
      },
    });
    assert.equal(result.ok, true);

    repo = await freshRepo(root, store);
    let branch = repo.branches.find((b) => b.name === 'feature');
    assert.equal(branch.delivery.status, 'ready');
    assert.equal(branch.delivery.mrUrl, 'https://example.com/mr/1');
    assert.equal(repo.counts.deliveries, 1);

    await assert.rejects(
      () =>
        performAction({
          store,
          repo,
          payload: { action: 'delivery.set', branch: 'feature', status: 'ready', mrUrl: 'not-a-url' },
        }),
      (error) => error instanceof ActionError && error.code === 'INVALID',
    );

    result = await performAction({
      store,
      repo,
      payload: { action: 'delivery.set', branch: 'feature', status: 'none' },
    });
    assert.equal(result.ok, true);
    repo = await freshRepo(root, store);
    branch = repo.branches.find((b) => b.name === 'feature');
    assert.equal(branch.delivery.status, 'none');
  } finally {
    cleanupDir(root);
  }
});

test('delivery push publishes the branch to a configured local remote', async () => {
  const { root, repoDir } = makeRepo();
  try {
    const remoteDir = path.join(root, 'remote.git');
    git(root, 'init', '--bare', '-q', remoteDir);
    git(repoDir, 'remote', 'add', 'origin', remoteDir);
    git(repoDir, 'branch', 'feature');
    const wt = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(wt, 'feature.txt', 'feature\n', 'feature work');

    const store = defaultStore();
    const repo = await freshRepo(root, store);
    const result = await performAction({
      store,
      repo,
      payload: { action: 'delivery.push', branch: 'feature' },
    });
    assert.equal(result.ok, true);
    assert.match(git(remoteDir, 'show-ref', 'refs/heads/feature'), /refs\/heads\/feature/);
  } finally {
    cleanupDir(root);
  }
});
