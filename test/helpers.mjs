import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverRepos, scanRepo } from '../src/scanner.mjs';

export function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
  }).trim();
}

export function makeRepo({ base = 'main', name = 'repo' } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-test-')));
  const repoDir = path.join(root, name);
  fs.mkdirSync(repoDir);
  git(repoDir, 'init', '-q', '-b', base);
  git(repoDir, 'config', 'user.email', 'test@example.com');
  git(repoDir, 'config', 'user.name', 'Test User');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# demo\n');
  git(repoDir, 'add', '.');
  git(repoDir, 'commit', '-qm', 'initial');
  return { root, repoDir };
}

export function addWorktree(repoDir, name, branch, { create = false } = {}) {
  const target = path.join(path.dirname(repoDir), name);
  if (create) git(repoDir, 'worktree', 'add', '-q', '-b', branch, target);
  else git(repoDir, 'worktree', 'add', '-q', target, branch);
  return fs.realpathSync(target);
}

export function commitFile(dir, file, content, message) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), content);
  git(dir, 'add', '--', file);
  git(dir, 'commit', '-qm', message);
}

export function cleanupDir(root) {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

export async function scanRoot(root, store) {
  const metas = await discoverRepos({ roots: [root], maxDepth: 4 });
  const repos = await Promise.all(metas.map((meta) => scanRepo(meta, store)));
  return { metas, repos };
}
