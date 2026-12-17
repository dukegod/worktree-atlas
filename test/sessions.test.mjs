import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultStore } from '../src/store.mjs';
import { defaultSessionPaths, loadSessions, attachSessions } from '../src/sessions.mjs';
import { makeRepo, addWorktree, cleanupDir, scanRoot, git } from './helpers.mjs';

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function jsonl(records) {
  return `${records.map((record) => JSON.stringify(record)).join('\n')}\n`;
}

function codexSession({ id, cwd, branch, repositoryUrl, source, nickname, timestamp }) {
  const payload = {
    id,
    cwd,
    timestamp: timestamp || '2026-12-16T10:00:00.000Z',
    model_provider: 'openai',
    git: {
      branch,
      commit_hash: '0000000000000000000000000000000000000000',
      repository_url: repositoryUrl,
    },
  };
  if (source) payload.source = source;
  if (nickname) payload.agent_nickname = nickname;
  return { timestamp: '2026-12-16T10:00:00.000Z', type: 'session_meta', payload };
}

test('loads Claude Code, Codex and Orca sessions and links them to worktrees', async () => {
  const { root, repoDir } = makeRepo();
  try {
    git(repoDir, 'branch', 'feature');
    const featureDir = addWorktree(repoDir, 'repo-feature', 'feature');

    const claudeDir = path.join(root, 'fake-claude', 'projects');
    const codexHome = path.join(root, 'fake-codex');
    const orcaDir = path.join(root, 'fake-orca');

    /* Claude Code main session (plus one nested subagent file) */
    const claudeSessionId = '11111111-1111-4111-8111-111111111111';
    const claudeProject = path.join(claudeDir, 'fake-project');
    write(
      path.join(claudeProject, `${claudeSessionId}.jsonl`),
      jsonl([
        {
          type: 'user',
          cwd: featureDir,
          gitBranch: 'feature',
          sessionId: claudeSessionId,
          timestamp: '2026-12-16T09:00:00.000Z',
        },
        { type: 'ai-title', aiTitle: 'Claude 退款任务', sessionId: claudeSessionId },
        {
          type: 'assistant',
          cwd: featureDir,
          gitBranch: 'feature',
          sessionId: claudeSessionId,
          timestamp: '2026-12-16T09:05:00.000Z',
        },
      ]),
    );
    write(
      path.join(claudeProject, claudeSessionId, 'subagents', 'agent-a.jsonl'),
      jsonl([{ type: 'user', cwd: featureDir, gitBranch: 'feature' }]),
    );

    /* Codex main session, linked Orca session, subagent and orphan */
    const codexSessionsDir = path.join(codexHome, 'sessions', '2026', '12', '16');
    const repositoryUrl = 'git@github.com:acme/repo.git';
    git(repoDir, 'remote', 'add', 'origin', repositoryUrl);

    write(
      path.join(codexSessionsDir, 'rollout-2026-12-16T10-00-00-codex-task-1.jsonl'),
      jsonl([
        codexSession({
          id: 'codex-task-1',
          cwd: repoDir,
          branch: 'feature',
          repositoryUrl,
          timestamp: '2026-12-16T10:00:00.000Z',
        }),
        { type: 'event_msg', payload: { type: 'task_started' } },
      ]),
    );
    write(
      path.join(codexSessionsDir, 'rollout-2026-12-16T10-01-00-codex-main.jsonl'),
      jsonl([
        codexSession({
          id: 'codex-main',
          cwd: repoDir,
          branch: 'main',
          repositoryUrl,
          timestamp: '2026-12-16T10:01:00.000Z',
        }),
      ]),
    );
    write(
      path.join(codexSessionsDir, 'rollout-2026-12-16T10-02-00-codex-sub.jsonl'),
      jsonl([
        codexSession({
          id: 'codex-sub',
          cwd: repoDir,
          branch: 'feature',
          repositoryUrl,
          source: {
            subagent: {
              thread_spawn: { parent_thread_id: 'codex-main', depth: 1, agent_path: '/root/review' },
            },
          },
          nickname: 'Hegel',
          timestamp: '2026-12-16T10:02:00.000Z',
        }),
      ]),
    );
    write(
      path.join(codexSessionsDir, 'rollout-2026-12-16T10-03-00-codex-orphan.jsonl'),
      jsonl([
        codexSession({
          id: 'codex-orphan',
          cwd: repoDir,
          branch: 'deleted-branch',
          repositoryUrl,
          timestamp: '2026-12-16T10:03:00.000Z',
        }),
      ]),
    );
    write(
      path.join(codexHome, 'session_index.jsonl'),
      jsonl([
        { id: 'codex-main', thread_name: 'Codex 主分支任务', updated_at: '2026-12-16T10:04:00.000Z' },
        { id: 'codex-task-1', thread_name: 'Codex 被 Orca 接管的线程', updated_at: '2026-12-16T10:00:00.000Z' },
      ]),
    );

    /* Orca: one session linked to a Codex thread, one standalone */
    fs.mkdirSync(orcaDir, { recursive: true });
    const db = new DatabaseSync(path.join(orcaDir, 'agent-session-domain.db'));
    db.exec(
      'CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT NOT NULL)',
    );
    const insert = db.prepare(
      'INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)',
    );
    insert.run(
      'orca-1',
      JSON.stringify({
        schemaVersion: 2,
        sessionId: 'orca-1',
        provider: 'codex',
        conversationName: 'Orca 合并后的任务',
        createdAt: Date.parse('2026-12-16T09:30:00.000Z'),
        updatedAt: Date.parse('2026-12-16T10:30:00.000Z'),
        location: {
          workspaceId: `ws-1::${repoDir}`,
          workspaceKind: 'git-worktree',
        },
        providerHandleChain: [
          { handle: { provider: 'codex', threadId: 'codex-task-1' } },
        ],
      }),
    );
    insert.run(
      'orca-2',
      JSON.stringify({
        schemaVersion: 2,
        sessionId: 'orca-2',
        provider: 'pi',
        conversationName: null,
        createdAt: Date.parse('2026-12-16T09:40:00.000Z'),
        updatedAt: Date.parse('2026-12-16T09:40:00.000Z'),
        location: { workspaceId: `ws-2::${repoDir}`, workspaceKind: 'git-worktree' },
        providerHandleChain: [],
      }),
    );
    db.close();

    const { sessions, sources } = await loadSessions(
      { sessionSources: { claude: true, codex: true, orca: true } },
      { claudeDir, codexHome, orcaDir, joycodeHome: path.join(root, 'no-joycode') },
    );

    assert.equal(sources.claude.loaded, 1);
    assert.equal(sources.codex.loaded, 4);
    assert.equal(sources.orca.loaded, 2);
    assert.equal(sources.claude.error, null);
    assert.equal(sources.codex.error, null);
    assert.equal(sources.orca.error, null);

    // The Codex thread linked by Orca is folded into the Orca session.
    assert.equal(sessions.some((session) => session.key === 'codex:codex-task-1'), false);
    const orcaMerged = sessions.find((session) => session.key === 'orca:orca-1');
    assert.ok(orcaMerged);
    assert.equal(orcaMerged.agent, 'orca');
    assert.equal(orcaMerged.provider, 'codex');
    assert.equal(orcaMerged.title, 'Orca 合并后的任务');
    assert.equal(orcaMerged.branch, 'feature');
    assert.equal(orcaMerged.linkedCodexId, 'codex-task-1');

    const claudeSession = sessions.find((session) => session.agent === 'claude');
    assert.ok(claudeSession);
    assert.equal(claudeSession.title, 'Claude 退款任务');
    assert.equal(claudeSession.cwd, featureDir);
    assert.equal(claudeSession.subagentCount, 1);

    const { repos } = await scanRoot(root, defaultStore());
    const repo = repos.find((item) => item.id && item.mainPath === repoDir);
    assert.ok(repo, 'repository should be discovered');

    const summary = await attachSessions([repo], sessions);
    const featureWt = repo.worktrees.find((wt) => wt.branch === 'feature');
    assert.ok(featureWt);

    const featureTitles = featureWt.sessions.map((session) => session.title).sort();
    assert.deepEqual(featureTitles, ['Claude 退款任务', 'Orca 合并后的任务']);
    assert.equal(featureWt.subagentCount, 2, 'one Claude nested + one Codex subagent');

    const mainWt = repo.worktrees.find((wt) => wt.isMain);
    const mainTitles = mainWt.sessions.map((session) => session.title).sort((a, b) =>
      String(a).localeCompare(String(b)),
    );
    assert.deepEqual(mainTitles, ['Codex 主分支任务', null].sort((a, b) => String(a).localeCompare(String(b))));

    assert.equal(repo.orphanSessions.length, 1);
    assert.equal(repo.orphanSessions[0].branch, 'deleted-branch');
    assert.equal(repo.orphanSessions[0].worktreePath, null);

    assert.equal(repo.sessionCount, 5);
    assert.equal(repo.subagentCount, 2);
    assert.equal(summary.matched, 5);
    assert.equal(summary.subagents, 2);
    assert.equal(summary.byAgent.claude, 1);
    assert.equal(summary.byAgent.orca, 2);
    assert.equal(summary.byAgent.codex, 2);

    const featureBranch = repo.branches.find((branch) => branch.name === 'feature');
    assert.equal(featureBranch.sessions.length, 2);
    const mainBranch = repo.branches.find((branch) => branch.name === 'main');
    assert.equal(mainBranch.sessions.length, 2);
    const orphanBranch = repo.branches.find((branch) => branch.name === 'deleted-branch');
    assert.equal(orphanBranch, undefined);
  } finally {
    cleanupDir(root);
  }
});

test('JoyCode uses its own home and allows an Atlas override', () => {
  assert.equal(defaultSessionPaths({}).joycodeHome, path.join(os.homedir(), '.joycode'));
  assert.equal(defaultSessionPaths({ JOYCODE_HOME: '/custom' }).joycodeHome, '/custom');
  assert.equal(
    defaultSessionPaths({ JOYCODE_HOME: '/custom', ATLAS_JOYCODE_HOME: '/demo' }).joycodeHome,
    '/demo',
  );
});

test('JoyCode keeps its own titles and child thread IDs and matches worktrees by branch', async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-joycode-')));
  t.after(() => cleanupDir(root));
  const joycodeHome = path.join(root, 'joycode');
  const codexHome = path.join(root, 'codex');
  const day = path.join('sessions', '2026', '12', '17');
  const parent = codexSession({ id: 'shared-id', cwd: root, branch: 'feature' });
  const child = codexSession({
    id: 'joy-child', cwd: root, branch: 'feature', source: { subagent: {} }, nickname: 'Review',
  });
  child.payload.session_id = parent.payload.id;
  child.payload.parent_thread_id = parent.payload.id;
  write(path.join(codexHome, day, 'rollout-parent.jsonl'), jsonl([parent]));
  write(path.join(joycodeHome, day, 'rollout-parent.jsonl'), jsonl([parent]));
  write(path.join(joycodeHome, day, 'rollout-child.jsonl'), jsonl([child]));
  write(path.join(joycodeHome, day, 'rollout-broken.jsonl'), '{partial');
  write(path.join(joycodeHome, 'archived_sessions', 'old.jsonl'), jsonl([
    codexSession({ id: 'archived', cwd: root, branch: 'main' }),
  ]));
  write(path.join(joycodeHome, 'session_index.jsonl'), jsonl([
    { id: 'shared-id', thread_name: 'JoyCode title', updated_at: '2026-12-17T12:00:00Z' },
    { id: 'shared-id', thread_name: 'Old title', updated_at: '2026-12-16T12:00:00Z' },
  ]));
  const sessionSources = { claude: false, orca: false, codex: true, joycode: true };
  const paths = { joycodeHome, codexHome };
  const { sessions, sources } = await loadSessions({ sessionSources }, paths);
  assert.deepEqual(sources.joycode, { enabled: true, loaded: 2, error: null });
  assert.equal(sessions.find((s) => s.key === 'codex:shared-id').title, null);
  assert.equal(sessions.find((s) => s.key === 'joycode:shared-id').title, 'JoyCode title');
  const wt = { path: path.join(root, 'wt'), branch: 'feature' };
  const repo = {
    mainPath: root, branches: [{ name: 'feature' }],
    worktrees: [{ path: root, isMain: true, branch: 'main' }, wt],
  };
  const summary = await attachSessions([repo], sessions);
  assert.equal(summary.byAgent.joycode, 1);
  assert.equal(wt.subagentCount, 1);
  assert.equal(wt.subagentSessions[0].key, 'joycode:joy-child');
  assert.equal(wt.subagentSessions[0].parentSessionId, 'shared-id');
  assert.equal(wt.subagentSessions[0].subagentNickname, 'Review');

  sessionSources.joycode = false;
  const disabled = await loadSessions({ sessionSources }, paths);
  assert.deepEqual(disabled.sessions.map((s) => s.key), ['codex:shared-id']);
  assert.deepEqual(disabled.sources.joycode, { enabled: false, loaded: 0, error: null });
});

test('a JoyCode child missing its id does not replace its parent with the same session_id', async (t) => {
  const joycodeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-joycode-'));
  t.after(() => cleanupDir(joycodeHome));
  const parent = { session_id: 'parent-1', cwd: joycodeHome };
  const child = { ...parent, parent_thread_id: 'parent-1' };
  const childId = '11111111-1111-4111-8111-111111111111';
  for (const [name, payload] of [['parent-1', parent], [childId, child]]) {
    write(path.join(joycodeHome, 'sessions', `rollout-${name}.jsonl`), jsonl([{ type: 'session_meta', payload }]));
  }
  const { sessions } = await loadSessions(
    { sessionSources: { claude: false, codex: false, orca: false, joycode: true } },
    { joycodeHome },
  );
  assert.equal(sessions.length, 2);
  assert.equal(sessions.find((s) => s.subagent).sessionId, childId);
  assert.equal(sessions.find((s) => !s.subagent).sessionId, 'parent-1');
});

test('session sources can be disabled and missing directories are tolerated', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'atlas-sessions-')));
  try {
    const missing = {
      claudeDir: path.join(root, 'no-claude'),
      codexHome: path.join(root, 'no-codex'),
      orcaDir: path.join(root, 'no-orca'),
      joycodeHome: path.join(root, 'no-joycode'),
    };
    const loaded = await loadSessions(
      { sessionSources: { claude: true, codex: true, orca: true } },
      missing,
    );
    assert.equal(loaded.sessions.length, 0);
    assert.equal(loaded.sources.claude.error, null);
    assert.equal(loaded.sources.codex.error, null);
    assert.equal(loaded.sources.orca.error, null);
    assert.deepEqual(loaded.sources.joycode, { enabled: true, loaded: 0, error: null });

    const disabled = await loadSessions(
      { sessionSources: { claude: false, codex: false, orca: false } },
      missing,
    );
    assert.equal(disabled.sessions.length, 0);
    assert.equal(disabled.sources.claude.enabled, false);
    assert.equal(disabled.sources.codex.enabled, false);
    assert.equal(disabled.sources.orca.enabled, false);
  } finally {
    cleanupDir(root);
  }
});
