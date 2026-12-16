import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { defaultStore } from '../src/store.mjs';
import { makeRepo, addWorktree, commitFile, cleanupDir, scanRoot, git } from './helpers.mjs';

test('discovers the main repo and worktrees, and reports branch/worktree relations', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const featureDir = addWorktree(repoDir, 'repo-feature', 'feature');
    commitFile(featureDir, 'feature.txt', 'hello\n', 'feature work');
    fs.writeFileSync(path.join(featureDir, 'README.md'), '# demo\nchanged\n');

    const store = defaultStore();
    const { metas, repos } = await scanRoot(root, store);
    assert.equal(metas.length, 1);
    assert.equal(repos.length, 1);
    const repo = repos[0];

    assert.equal(repo.error, null);
    assert.equal(repo.baseRef, 'main');
    assert.equal(repo.baseBranch, 'main');
    assert.equal(repo.baseWorktreePath, repoDir);
    assert.equal(repo.worktrees.length, 2);
    assert.equal(repo.branches.length, 2);

    const feature = repo.branches.find((b) => b.name === 'feature');
    assert.equal(feature.ahead, 1);
    assert.equal(feature.behind, 0);
    assert.equal(feature.merged, false);
    assert.equal(feature.checkedOutIn.length, 1);
    assert.equal(feature.recentCommits.length, 1);
    assert.equal(feature.recentCommits[0].subject, 'feature work');

    const featureWt = repo.worktrees.find((w) => w.branch === 'feature');
    assert.equal(featureWt.path, featureDir);
    assert.equal(featureWt.dirty, true);
    assert.equal(featureWt.modified, 1);
    assert.equal(featureWt.isMain, false);

    const mainWt = repo.worktrees.find((w) => w.isMain);
    assert.equal(mainWt.dirty, false);
    assert.equal(repo.counts.active, 1);
    assert.equal(repo.counts.dirty, 1);
  } finally {
    cleanupDir(root);
  }
});

test('detects squash-merged branches through patch-equivalence', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'squashed');
    const wt = addWorktree(repoDir, 'repo-squashed', 'squashed');
    commitFile(wt, 'squashed.txt', 'content\n', 'add squashed file');

    git(repoDir, 'merge', '--squash', 'squashed');
    git(repoDir, 'commit', '-qm', 'squash merge');

    const store = defaultStore();
    const { repos, metas } = await scanRoot(root, store);
    const repo = repos[0];
    const branch = repo.branches.find((b) => b.name === 'squashed');
    assert.equal(branch.ahead, 1, 'tip is not an ancestor of main');
    assert.throws(() => git(repoDir, 'merge-base', '--is-ancestor', 'squashed', 'main'));
    assert.equal(branch.patchMerged, true, 'patch-id says squashed');
    assert.equal(branch.merged, true, 'effective state is merged');
    assert.equal(branch.delivery.status, 'merged');
    assert.ok(repo.attention.mergedBranches.includes('squashed'));
    assert.equal(metas.length, 1);
  } finally {
    cleanupDir(root);
  }
});

test('ignores non-repository directories and submodule-like nested repos', async () => {
  const { root, repoDir } = makeRepo();
  try {
    fs.mkdirSync(path.join(root, 'plain', 'nested'), { recursive: true });
    const store = defaultStore();
    const { repos } = await scanRoot(root, store);
    assert.equal(repos.length, 1);
    assert.equal(repos[0].mainPath, repoDir);
  } finally {
    cleanupDir(root);
  }
});

test('keeps scanning when a directory contains a bogus .git folder', async () => {
  const { root, repoDir } = makeRepo();
  try {
    fs.mkdirSync(path.join(root, '.git', 'ai'), { recursive: true });
    const store = defaultStore();
    const { repos } = await scanRoot(root, store);
    assert.equal(repos.length, 1);
    assert.equal(repos[0].mainPath, repoDir);
  } finally {
    cleanupDir(root);
  }
});
