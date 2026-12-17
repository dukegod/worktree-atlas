import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_DIR = path.join(PROJECT_ROOT, '.demo');
const ROOT = path.join(DEMO_DIR, 'root');
const DATA_DIR = path.join(DEMO_DIR, 'data');
const WT_ROOT = path.join(ROOT, '.worktrees');
const SESSIONS_DIR = path.join(DEMO_DIR, 'sessions');

fs.rmSync(DEMO_DIR, { recursive: true, force: true });
fs.mkdirSync(ROOT, { recursive: true });
fs.mkdirSync(WT_ROOT, { recursive: true });

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

function gitAllowFail(cwd, ...args) {
  try {
    return git(cwd, ...args);
  } catch {
    return '';
  }
}

function write(dir, file, content) {
  const full = path.join(dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function commit(dir, file, content, message) {
  write(dir, file, content);
  git(dir, 'add', '--', file);
  git(dir, 'commit', '-qm', message);
}

function initRepo(name) {
  const repo = path.join(ROOT, name);
  fs.mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 'demo@example.com');
  git(repo, 'config', 'user.name', 'Demo Agent');
  git(repo, 'config', 'commit.gpgsign', 'false');
  write(repo, 'README.md', `# ${name}\n\nDemo repository for Worktree Atlas.\n`);
  write(repo, 'src/app.js', 'export function main() {\n  return "ok";\n}\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'chore: initial commit');
  return repo;
}

function addWorktree(repo, name, branch) {
  const target = path.join(WT_ROOT, `${name}--${branch.replace(/\//g, '-')}`);
  git(repo, 'worktree', 'add', '-q', '-b', branch, target);
  return target;
}

function repoId(repo) {
  const commonDir = fs.realpathSync(path.join(repo, '.git'));
  return crypto.createHash('sha1').update(commonDir).digest('hex').slice(0, 12);
}

/* ---------- payment-service ---------- */

const payment = initRepo('payment-service');

const retryWt = addWorktree(payment, 'payment-service', 'fix/retry-timeout');
commit(retryWt, 'src/retry.js', 'export const MAX_RETRIES = 3;\nexport const BACKOFF_MS = 250;\n', 'fix: retry with exponential backoff');
commit(retryWt, 'src/retry.js', 'export const MAX_RETRIES = 3;\nexport const BACKOFF_MS = 500;\nexport const JITTER = true;\n', 'fix: add jitter to retry backoff');
write(retryWt, 'notes/tmp-retry.md', 'TODO: remove before merge\n');

const refundWt = addWorktree(payment, 'payment-service', 'feature/refund-flow');
commit(refundWt, 'src/refund.js', 'export function refund(order) {\n  return { amount: order.amount, status: "pending" };\n}\n', 'feat: add refund skeleton');
commit(refundWt, 'src/refund.js', 'export function refund(order, idempotencyKey) {\n  if (!idempotencyKey) throw new Error("idempotency key required");\n  return { amount: order.amount, status: "pending", idempotencyKey };\n}\n', 'feat: enforce idempotency key');
commit(refundWt, 'test/refund.test.js', 'import { refund } from "../src/refund.js";\n\ntest("refund requires key", () => {\n  expect(() => refund({ amount: 10 })).toThrow();\n});\n', 'test: cover refund idempotency');

commit(payment, 'src/app.js', 'export function main() {\n  return "ok";\n}\n\nexport const version = "1.4.0";\n', 'chore: bump service version');
commit(payment, 'src/checkout.js', 'export function checkout(cart) {\n  return cart.total;\n}\n', 'feat: extract checkout helper');

const depsWt = addWorktree(payment, 'payment-service', 'chore/deps');
commit(depsWt, 'package.json', '{\n  "name": "payment-service",\n  "version": "1.4.0"\n}\n', 'chore: add package manifest');
git(payment, 'merge', '--no-ff', '--no-edit', 'chore/deps');

const docsWt = addWorktree(payment, 'payment-service', 'docs/onboarding');
commit(docsWt, 'docs/onboarding.md', '# Onboarding\n\nRead the runbook before touching payments.\n', 'docs: add onboarding note');
git(payment, 'worktree', 'remove', docsWt);

git(payment, 'remote', 'add', 'origin', 'git@github.com:acme/payment-service.git');

/* ---------- agent-orchestrator ---------- */

const orchestrator = initRepo('agent-orchestrator');

const auditWt = addWorktree(orchestrator, 'agent-orchestrator', 'feature/audit-log');
commit(auditWt, 'src/audit.js', 'export function audit(event) {\n  return { ...event, at: Date.now() };\n}\n', 'feat: add audit event helper');
git(orchestrator, 'merge', '--squash', 'feature/audit-log');
git(orchestrator, 'commit', '-qm', 'feat: add audit log (squash)');

const poolWt = addWorktree(orchestrator, 'agent-orchestrator', 'feature/worker-pool');
commit(poolWt, 'README.md', '# agent-orchestrator\n\nWorker pool with 8 concurrent agents.\n', 'docs: describe worker pool');
commit(orchestrator, 'README.md', '# agent-orchestrator\n\nWorker pool with adaptive concurrency.\n', 'docs: describe adaptive concurrency');
gitAllowFail(poolWt, 'rebase', 'main'); // leave a rebase conflict in progress

git(orchestrator, 'remote', 'add', 'origin', 'git@github.com:acme/agent-orchestrator.git');

/* ---------- fake agent session metadata ---------- */

const now = Date.now();
const isoMinutesAgo = (minutes) => new Date(now - minutes * 60 * 1000).toISOString();

// Claude Code: ~/.claude/projects/<project>/<session>.jsonl
const claudeProjects = path.join(SESSIONS_DIR, 'claude', 'projects');
const claudeProject = path.join(claudeProjects, 'demo-payment-service');
const claudeSessionId = 'a1111111-1111-4111-8111-111111111111';
write(
  claudeProject,
  `${claudeSessionId}.jsonl`,
  [
    {
      type: 'user',
      cwd: refundWt,
      gitBranch: 'feature/refund-flow',
      sessionId: claudeSessionId,
      timestamp: isoMinutesAgo(48),
    },
    { type: 'ai-title', aiTitle: '补齐退款幂等校验的边界用例', sessionId: claudeSessionId },
    {
      type: 'assistant',
      cwd: refundWt,
      gitBranch: 'feature/refund-flow',
      sessionId: claudeSessionId,
      timestamp: isoMinutesAgo(32),
    },
  ]
    .map((record) => JSON.stringify(record))
    .join('\n') + '\n',
);
write(
  path.join(claudeProject, claudeSessionId, 'subagents'),
  'agent-demo.jsonl',
  `${JSON.stringify({ type: 'user', cwd: refundWt, gitBranch: 'feature/refund-flow' })}\n`,
);

// Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl + session_index.jsonl
const codexHome = path.join(SESSIONS_DIR, 'codex');
const codexDay = path.join(codexHome, 'sessions', '2026', '12', '16');
const codexRepository = 'git@github.com:acme/payment-service.git';
const codexSession = (id, branch, extra = {}) => ({
  timestamp: isoMinutesAgo(42),
  type: 'session_meta',
  payload: {
    id,
    cwd: payment,
    timestamp: isoMinutesAgo(42),
    model_provider: 'openai',
    originator: 'Codex Desktop',
    git: { branch, repository_url: codexRepository, commit_hash: '0000000000000000000000000000000000000000' },
    ...extra,
  },
});
write(
  codexDay,
  'rollout-2026-12-16T12-00-00-codex-demo-refund.jsonl',
  `${JSON.stringify(codexSession('codex-demo-refund', 'feature/refund-flow'))}\n`,
);
write(
  codexDay,
  'rollout-2026-12-16T12-01-00-codex-demo-retry.jsonl',
  `${JSON.stringify(codexSession('codex-demo-retry', 'fix/retry-timeout'))}\n`,
);
write(
  codexDay,
  'rollout-2026-12-16T12-02-00-codex-demo-sub.jsonl',
  `${JSON.stringify(
    codexSession('codex-demo-sub', 'feature/refund-flow', {
      source: {
        subagent: {
          thread_spawn: { parent_thread_id: 'codex-demo-refund', depth: 1, agent_path: '/root/refund-review' },
        },
      },
      agent_nickname: 'Hegel',
    }),
  )}\n`,
);
write(
  codexHome,
  'session_index.jsonl',
  [
    { id: 'codex-demo-refund', thread_name: '退款幂等校验', updated_at: isoMinutesAgo(35) },
    { id: 'codex-demo-retry', thread_name: '重试超时与抖动策略', updated_at: isoMinutesAgo(28) },
  ]
    .map((record) => JSON.stringify(record))
    .join('\n') + '\n',
);

// JoyCode CLI and desktop share one rollout directory and title index.
const joycodeHome = path.join(SESSIONS_DIR, 'joycode');
const joycodeDay = path.join(joycodeHome, 'sessions', '2026', '12', '17');
const joycodeParent = 'joycode-demo-retry';
const joycodeMeta = {
  cwd: retryWt,
  timestamp: isoMinutesAgo(12),
  session_id: joycodeParent,
  git: { branch: 'fix/retry-timeout' },
};
for (const thread of [
  { id: joycodeParent, source: 'cli' },
  { id: 'joycode-demo-child', parent_thread_id: joycodeParent, source: { subagent: {} }, agent_nickname: 'Review' },
]) {
  const record = { type: 'session_meta', payload: { ...joycodeMeta, ...thread } };
  write(joycodeDay, `rollout-${thread.id}.jsonl`, JSON.stringify(record) + '\n');
}
write(
  joycodeHome,
  'session_index.jsonl',
  JSON.stringify({ id: joycodeParent, thread_name: '验证超时重试上限', updated_at: isoMinutesAgo(8) }) + '\n',
);

// Orca: Application Support/Orca/agent-session-domain.db
const orcaDir = path.join(SESSIONS_DIR, 'orca');
fs.mkdirSync(orcaDir, { recursive: true });
const orcaDb = new DatabaseSync(path.join(orcaDir, 'agent-session-domain.db'));
orcaDb.exec(
  'CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT NOT NULL)',
);
const insertOrca = orcaDb.prepare(
  'INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)',
);
insertOrca.run(
  'orca-demo-retry',
  JSON.stringify({
    schemaVersion: 2,
    sessionId: 'orca-demo-retry',
    provider: 'codex',
    conversationName: '重试超时与抖动策略',
    createdAt: now - 40 * 60 * 1000,
    updatedAt: now - 18 * 60 * 1000,
    location: { workspaceId: `demo-ws-retry::${payment}`, workspaceKind: 'git-worktree' },
    providerHandleChain: [{ handle: { provider: 'codex', threadId: 'codex-demo-retry' } }],
  }),
);
insertOrca.run(
  'orca-demo-plan',
  JSON.stringify({
    schemaVersion: 2,
    sessionId: 'orca-demo-plan',
    provider: 'pi',
    conversationName: '支付服务重构的整体规划',
    createdAt: now - 70 * 60 * 1000,
    updatedAt: now - 55 * 60 * 1000,
    location: { workspaceId: `demo-ws-plan::${payment}`, workspaceKind: 'git-worktree' },
    providerHandleChain: [],
  }),
);
orcaDb.close();

/* ---------- deliver records ---------- */

const store = {
  version: 1,
  config: {
    roots: [ROOT],
    maxDepth: 5,
    baseOverrides: {},
    sessionSources: { claude: true, codex: true, orca: true, joycode: true },
  },
  deliveries: {
    [repoId(payment)]: {
      'feature/refund-flow': {
        status: 'ready',
        mrUrl: 'https://github.com/acme/payment-service/pull/128',
        note: '退款主流程 + 幂等校验，等待评审',
        updatedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
      },
      'fix/retry-timeout': {
        status: 'delivered',
        mrUrl: 'https://github.com/acme/payment-service/pull/126',
        note: '重试超时修复，已提交评审',
        updatedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      },
    },
  },
  history: [],
};

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.writeFileSync(path.join(DATA_DIR, 'store.json'), JSON.stringify(store, null, 2));

console.log('Demo repositories created under:', ROOT);
console.log('Demo data store written to:', DATA_DIR);
console.log('');
console.log('Start the console with:');
console.log('  npm run start:demo');
