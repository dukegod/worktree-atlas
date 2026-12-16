const ICON_PATHS = {
  branch:
    '<circle cx="6" cy="4" r="2"/><circle cx="6" cy="20" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 6v12"/><path d="M6 8c0-2 2-2 4-2h2c4 0 6 2 6 4v2"/>',
  folder:
    '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  refresh:
    '<path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M3 21v-5h5"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  settings:
    '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.4"/><circle cx="15" cy="17" r="2.4"/>',
  alert:
    '<path d="M12 3 2 20h20z"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="17" r=".6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
  external:
    '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  trash:
    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  merge:
    '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M6 15V9a4 4 0 0 1 4-4h2"/><path d="M18 9v2a4 4 0 0 1-4 4H6"/>',
  rebase:
    '<path d="M5 4v16"/><circle cx="5" cy="4" r="2"/><circle cx="5" cy="20" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 4h4a4 4 0 0 1 4 4v2"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".6"/>',
  robot:
    '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><path d="M9 14h.01M15 14h.01"/><path d="M9 17h6"/>',
};

const DELIVERY_LABELS = {
  none: '未交付',
  ready: '待交付',
  delivered: '已交付',
  merged: '已合并',
  abandoned: '已放弃',
};

const DELIVERY_ORDER = ['none', 'ready', 'delivered', 'merged', 'abandoned'];

const ACTION_LABELS = {
  setBase: '设置主干',
  fetch: '刷新远端',
  cleanup: '清理',
  rebase: 'Rebase',
  merge: '合并',
  abort: '中止操作',
  'delivery.set': '交付状态',
  'delivery.push': '推送分支',
};

const S = {
  data: null,
  loading: true,
  error: null,
  selectedRepoId: (() => {
    try {
      return localStorage.getItem('atlas.repo');
    } catch {
      return null;
    }
  })(),
  drawer: null,
  modal: null,
  modalForce: false,
  search: '',
  filter: 'all',
  busy: null,
  toast: null,
  toastTimer: null,
  pollTimer: null,
};

function icon(name, size = 16, cls = '') {
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}

function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
}

function tag(text, tone = 'muted') {
  return `<span class="chip chip-${tone}">${esc(text)}</span>`;
}

function shortSha(sha) {
  return String(sha || '').slice(0, 7);
}

function shortPath(p) {
  const value = String(p || '');
  if (!value) return '';
  const parts = value.split('/').filter(Boolean);
  if (parts.length <= 2) return value;
  return `…/${parts.slice(-2).join('/')}`;
}

function relTime(iso) {
  if (!iso) return '';
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return '';
  const diff = Date.now() - time;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 30 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

function fullTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', { hour12: false });
}

/* ---------------- agent sessions ---------------- */

const AGENT_LABELS = { claude: 'Claude Code', codex: 'Codex', orca: 'Orca' };

function agentLabel(session) {
  if (session.agent === 'orca' && session.provider) {
    const provider =
      session.provider === 'codex'
        ? 'Codex'
        : session.provider === 'pi'
          ? 'Pi'
          : session.provider;
    return `Orca · ${provider}`;
  }
  return AGENT_LABELS[session.agent] || session.agent || 'Agent';
}

function agentPill(session) {
  return `<span class="agent-pill agent-${esc(session.agent || 'unknown')}" title="${esc(agentLabel(session))}">${esc(agentLabel(session))}</span>`;
}

function uniqueAgentPills(sessions) {
  const seen = new Map();
  for (const session of sortedSessions(sessions)) {
    const label = agentLabel(session);
    if (!seen.has(label)) seen.set(label, session);
  }
  return [...seen.entries()].map(([, session]) => agentPill(session)).join('');
}

function sortedSessions(list) {
  return [...(list || [])].sort(
    (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0),
  );
}

function shortSessionId(id) {
  const text = String(id || '');
  return text.length > 14 ? `${text.slice(0, 8)}…${text.slice(-4)}` : text;
}

function renderNodeSessions(sessions, subagentCount = 0) {
  const list = sortedSessions(sessions);
  if (!list.length && !subagentCount) return '';
  const latest = list[0] || null;
  return `<div class="gnode-sessions">
    ${list.length ? `<span class="session-agents">${uniqueAgentPills(list)}</span>` : ''}
    ${
      latest
        ? `<span class="session-title" title="${esc(latest.title || '')}">${esc(latest.title || '未命名会话')}</span>`
        : '<span class="session-title muted">子会话</span>'
    }
    ${list.length > 1 ? `<span class="session-more">+${list.length - 1}</span>` : ''}
    ${
      subagentCount
        ? `<span class="session-subagent" title="子会话（subagent）数量">${icon('robot', 10)}${subagentCount}</span>`
        : ''
    }
    ${latest ? `<span class="session-time" title="${esc(fullTime(latest.updatedAt))}">${esc(relTime(latest.updatedAt))}</span>` : ''}
  </div>`;
}

function sessionCardsHtml(sessions) {
  const list = sortedSessions(sessions);
  if (!list.length) return '';
  return `<div class="session-list">${list
    .map(
      (session) => `<div class="session-card">
        <div class="session-card-head">
          ${agentPill(session)}
          <span class="session-card-title" title="${esc(session.title || '')}">${esc(session.title || '未命名会话')}</span>
          <span class="session-card-time" title="${esc(fullTime(session.updatedAt))}">${esc(relTime(session.updatedAt))}</span>
        </div>
        <div class="session-card-meta">
          <span class="mono" title="${esc(session.sessionId || '')}">${esc(shortSessionId(session.sessionId))}</span>
          ${session.branch ? `<span class="mono">${esc(session.branch)}</span>` : ''}
          ${!session.worktreePath && session.cwd ? `<span class="mono session-cwd" title="${esc(session.cwd)}">${esc(shortPath(session.cwd))}</span>` : ''}
          ${session.subagentCount ? `<span>含 ${session.subagentCount} 个子会话</span>` : ''}
        </div>
        ${session.linkedCodexId ? `<div class="session-card-sub">关联 Codex 线程 <span class="mono" title="${esc(session.linkedCodexId)}">${esc(shortSessionId(session.linkedCodexId))}</span></div>` : ''}
        ${session.subagentNickname || session.subagentPath ? `<div class="session-card-sub">subagent ${esc(session.subagentNickname || '')}${session.subagentPath ? ` · ${esc(session.subagentPath)}` : ''}</div>` : ''}
      </div>`,
    )
    .join('')}</div>`;
}

/* ---------------- data helpers ---------------- */

function currentRepo() {
  return (S.data?.repos || []).find((repo) => repo.id === S.selectedRepoId) || null;
}

function branchByName(repo, name) {
  return repo?.branches?.find((branch) => branch.name === name) || null;
}

function worktreeForBranch(repo, name) {
  return repo?.worktrees?.find((wt) => wt.branch === name || wt.taskBranch === name) || null;
}

function ensureRepoSelection() {
  const repos = S.data?.repos || [];
  if (!repos.length) {
    S.selectedRepoId = null;
    return;
  }
  if (!repos.some((repo) => repo.id === S.selectedRepoId)) {
    let saved = null;
    try {
      saved = localStorage.getItem('atlas.repo');
    } catch {
      saved = null;
    }
    S.selectedRepoId = repos.some((repo) => repo.id === saved) ? saved : repos[0].id;
  }
  try {
    localStorage.setItem('atlas.repo', S.selectedRepoId);
  } catch {
    /* ignore */
  }
}

function applyUrlParams() {
  let params;
  try {
    params = new URLSearchParams(location.search);
  } catch {
    return;
  }
  const repoParam = params.get('repo');
  if (repoParam && (S.data?.repos || []).some((repo) => repo.id === repoParam)) {
    S.selectedRepoId = repoParam;
  }
  const branchParam = params.get('branch');
  if (branchParam) {
    const repo = currentRepo();
    if (repo) {
      if (branchByName(repo, branchParam)) {
        S.drawer = { branch: branchParam, worktreePath: null };
      } else if (repo.worktrees.some((wt) => wt.path === branchParam)) {
        S.drawer = { branch: null, worktreePath: branchParam };
      }
    }
  }
}

function compareUrls(repo, branchName) {
  if (!repo?.webUrl) return { compare: null, createMr: null };
  const base = repo.baseBranch || repo.baseRef || 'main';
  const baseEnc = encodeURIComponent(base);
  const branchEnc = encodeURIComponent(branchName);
  if (repo.provider === 'github') {
    const url = `${repo.webUrl}/compare/${baseEnc}...${branchEnc}`;
    return { compare: url, createMr: url };
  }
  if (repo.provider === 'gitlab') {
    return {
      compare: `${repo.webUrl}/-/compare/${baseEnc}...${branchEnc}`,
      createMr: `${repo.webUrl}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${branchEnc}&merge_request%5Btarget_branch%5D=${baseEnc}`,
    };
  }
  return { compare: repo.webUrl, createMr: repo.webUrl };
}

/* ---------------- API ---------------- */

async function fetchState() {
  const res = await fetch('/api/state', { cache: 'no-store' });
  if (!res.ok) throw new Error(`读取状态失败 (${res.status})`);
  return res.json();
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: `HTTP ${res.status}` };
  }
  if (!res.ok) {
    const error = new Error(data?.error || `请求失败 (${res.status})`);
    error.status = res.status;
    error.body = data;
    throw error;
  }
  return data;
}

async function runAction(payload) {
  try {
    const data = await postJson('/api/actions', payload);
    if (data.state) {
      S.data = data.state;
      ensureRepoSelection();
    }
    return { ok: true, body: data };
  } catch (error) {
    const body = error.body || { ok: false, error: error.message };
    if (body.state) {
      S.data = body.state;
      ensureRepoSelection();
    }
    return { ok: false, body };
  }
}

function toast(message, kind = 'info') {
  S.toast = { message, kind };
  clearTimeout(S.toastTimer);
  S.toastTimer = setTimeout(() => {
    S.toast = null;
    renderOverlays();
  }, 3600);
  renderOverlays();
}

/* ---------------- topbar / sidebar ---------------- */

function renderTopbar() {
  const scanning = S.busy === 'scan' || Boolean(S.data?.scanning);
  const repos = S.data?.repos || [];
  const worktrees = repos.reduce((sum, repo) => sum + (repo.counts?.worktrees || 0), 0);
  const progress = S.data?.progress;
  let status;
  if (scanning) {
    if (progress?.phase === 'discovering') status = '正在发现本机仓库…';
    else if (progress?.phase === 'scanning') status = `正在扫描仓库 ${progress.done}/${progress.total}`;
    else if (progress?.phase === 'sessions') status = '正在读取 agent 会话…';
    else status = '正在扫描本机仓库…';
  } else if (!S.data) {
    status = '正在连接本地服务…';
  } else {
    status = `上次扫描 ${relTime(S.data.generatedAt) || '—'}`;
  }

  return `<header class="topbar">
    <div class="brand">
      <div class="brand-mark">${icon('branch', 19)}</div>
      <div class="brand-text">
        <strong>Worktree Atlas</strong>
        <span>Agent worktree console</span>
      </div>
    </div>
    <div class="topbar-status">
      <span class="status-dot ${scanning || !S.data ? 'pulse' : ''}"></span>
      <span>${esc(status)}</span>
      ${S.data ? `<span class="sep">·</span><span>${repos.length} 项目</span><span class="sep">·</span><span>${worktrees} worktrees</span>` : ''}
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" data-act="open-history" title="操作记录" ${S.data ? '' : 'disabled'}>${icon('history', 18)}</button>
      <button class="icon-btn" data-act="open-settings" title="扫描设置" ${S.data ? '' : 'disabled'}>${icon('settings', 18)}</button>
      <button class="btn btn-primary" data-act="scan" ${scanning ? 'disabled' : ''}>
        ${icon('refresh', 15, scanning ? 'spin' : '')}
        <span>${scanning ? '扫描中' : '重新扫描'}</span>
      </button>
    </div>
  </header>`;
}

function renderProjectList() {
  const repos = visibleRepos();
  if (!repos.length) {
    const text = S.data?.scanning
      ? '正在扫描…'
      : S.search
        ? '没有匹配的项目'
        : '还没有发现 git 仓库';
    return `<div class="empty-list">${text}</div>`;
  }
  return repos
    .map((repo) => {
      const c = repo.counts || {};
      const selected = repo.id === S.selectedRepoId;
      let dot = 'ok';
      if (repo.error) dot = 'err';
      else if (c.conflicts > 0) dot = 'err';
      else if (c.dirty > 0) dot = 'warn';
      else if ((c.merged || 0) + (c.prunable || 0) > 0) dot = 'info';
      const meta = [];
      meta.push(`<span>${c.worktrees || 0} worktrees</span>`);
      meta.push(`<span>${c.branches || 0} 分支</span>`);
      if (repo.sessionCount) meta.push(`<span>${repo.sessionCount} 会话</span>`);
      if (c.dirty) meta.push(`<span class="warn">${c.dirty} dirty</span>`);
      if (c.conflicts) meta.push(`<span class="err">${c.conflicts} 冲突</span>`);
      return `<button class="project-item ${selected ? 'is-selected' : ''}" data-act="select-repo" data-id="${esc(repo.id)}" title="${esc(repo.mainPath)}">
        <div class="project-top">
          <span class="pdot pdot-${dot}"></span>
          <span class="pname">${esc(repo.name)}</span>
          ${c.active ? `<span class="pbadge">${c.active}</span>` : ''}
        </div>
        <div class="ppath">${esc(shortPath(repo.mainPath))}</div>
        <div class="pmeta">${meta.join('')}</div>
      </button>`;
    })
    .join('');
}

function visibleRepos() {
  const repos = S.data?.repos || [];
  const query = S.search.trim().toLowerCase();
  if (!query) return repos;
  return repos.filter(
    (repo) =>
      repo.name.toLowerCase().includes(query) || repo.mainPath.toLowerCase().includes(query),
  );
}

function renderSidebar() {
  const repos = S.data?.repos || [];
  const roots = S.data?.config?.roots || [];
  return `<aside class="sidebar">
    <div class="sidebar-head">
      <div class="sidebar-title">
        <span>项目</span>
        <span class="count" id="project-count">${repos.length}</span>
      </div>
      <div class="search-box">
        ${icon('search', 15)}
        <input id="search-input" type="text" placeholder="筛选项目或路径" autocomplete="off" spellcheck="false" value="${esc(S.search)}" />
      </div>
    </div>
    <div class="project-list" id="project-list">${renderProjectList()}</div>
    <div class="sidebar-foot">
      <div class="foot-label">${icon('folder', 13)}<span>扫描根目录</span></div>
      ${roots
        .slice(0, 2)
        .map((root) => `<div class="foot-root" title="${esc(root)}">${esc(shortPath(root))}</div>`)
        .join('')}
      ${roots.length > 2 ? `<div class="foot-root">还有 ${roots.length - 2} 个目录…</div>` : ''}
      ${roots.length === 0 ? '<div class="foot-root muted">尚未配置</div>' : ''}
      <button class="link-btn" data-act="open-settings">管理扫描目录 ${icon('arrow-right', 12)}</button>
    </div>
  </aside>`;
}

/* ---------------- main ---------------- */

function renderMain() {
  if (!S.data) {
    if (S.error) {
      return `<main class="main"><div class="main-state">
        <div class="repo-error">
          <h3>无法连接本地服务</h3>
          <p>${esc(S.error)}</p>
          <button class="btn btn-primary" data-act="reload">${icon('refresh', 14)}<span>重试</span></button>
        </div>
      </div></main>`;
    }
    return `<main class="main"><div class="main-state">
      <div class="spinner big"></div>
      <h2>正在发现本机仓库…</h2>
      <p>首次扫描会遍历扫描根目录，自动跳过 node_modules、Library 等大目录。</p>
    </div></main>`;
  }

  const repos = S.data.repos || [];
  if (S.data.scanning && repos.length === 0) {
    const progress = S.data.progress;
    let detail = '首次扫描会遍历扫描根目录，自动跳过 node_modules、Library 等大目录。';
    if (progress?.phase === 'discovering') detail = '正在遍历扫描根目录，寻找 git 仓库…';
    else if (progress?.phase === 'scanning') {
      detail = `已发现 ${progress.total} 个仓库，正在读取 worktree 与分支状态（${progress.done}/${progress.total}）。`;
    }
    return `<main class="main"><div class="main-state">
      <div class="spinner big"></div>
      <h2>正在扫描本机仓库…</h2>
      <p>${esc(detail)}</p>
    </div></main>`;
  }
  if (!repos.length) return renderEmpty();
  const repo = currentRepo();
  if (!repo) {
    return `<main class="main"><div class="main-state"><h2>请选择一个项目</h2></div></main>`;
  }
  if (repo.error) {
    return `<main class="main">
      <div class="main-head">
        <div class="head-title">
          <div class="eyebrow">${icon('folder', 13)} 项目</div>
          <h1>${esc(repo.name)}</h1>
          <div class="head-path">${esc(repo.mainPath)}</div>
        </div>
      </div>
      <div class="repo-error">
        <h3>无法读取该项目</h3>
        <p>${esc(repo.error)}</p>
        <button class="btn btn-primary" data-act="scan">${icon('refresh', 14)}<span>重新扫描</span></button>
      </div>
    </main>`;
  }
  return `<main class="main">${renderRepo(repo)}</main>`;
}

function renderEmpty() {
  const roots = S.data?.config?.roots || [];
  return `<main class="main">
    <div class="onboarding">
      <div class="onboarding-art">${icon('branch', 30)}</div>
      <h2>还没有发现 git 仓库</h2>
      <p>Worktree Atlas 会扫描配置的根目录，自动发现所有 git 仓库及其 worktrees，并按「主干 → 工作区/分支 → 交付」展示关系。</p>
      <div class="onboarding-roots">
        ${roots.map((root) => `<span class="root-chip">${icon('folder', 13)}${esc(root)}</span>`).join('') || '<span class="muted">尚未配置扫描目录</span>'}
      </div>
      <div class="onboarding-actions">
        <button class="btn btn-ghost" data-act="open-settings">${icon('settings', 14)}<span>调整扫描目录</span></button>
        <button class="btn btn-primary" data-act="scan">${icon('refresh', 14)}<span>重新扫描</span></button>
      </div>
      <div class="onboarding-tip">默认扫描主目录。如果项目在其他磁盘或更深的位置，把目录加入扫描根目录即可。</div>
    </div>
  </main>`;
}

function renderRepo(repo) {
  return `${renderRepoHead(repo)}
    ${renderStats(repo)}
    ${renderAttention(repo)}
    ${renderGraph(repo)}
    ${renderOrphanSessions(repo)}
    ${renderBranchTable(repo)}`;
}

function renderRepoHead(repo) {
  const names = repo.branches.map((branch) => branch.name);
  if (repo.baseRef && !names.includes(repo.baseRef)) names.unshift(repo.baseRef);
  const options = names.length
    ? names
        .map((name) => {
          const local = repo.branches.some((branch) => branch.name === name);
          return `<option value="${esc(name)}" ${name === repo.baseRef ? 'selected' : ''}>${esc(name)}${local ? '' : ' (远端)'}</option>`;
        })
        .join('')
    : '<option value="">无分支</option>';

  return `<div class="main-head">
    <div class="head-title">
      <div class="eyebrow">${icon('folder', 13)} 项目 <span>/</span> ${esc(repo.provider || 'local')}</div>
      <h1>${esc(repo.name)}</h1>
      <div class="head-path" title="${esc(repo.mainPath)}">${esc(repo.mainPath)}</div>
    </div>
    <div class="head-actions">
      <label class="select-wrap" title="选择用于比较与合并的主干分支">
        <span>主干基准</span>
        <select id="base-select" data-act="base-select" ${names.length ? '' : 'disabled'}>${options}</select>
      </label>
      <button class="btn btn-ghost" data-act="fetch-remote" ${repo.remotes.length ? '' : 'disabled'} title="${repo.remotes.length ? '执行 git fetch --prune --all' : '未配置远端'}">
        ${icon('refresh', 14)}<span>刷新远端</span>
      </button>
    </div>
  </div>`;
}

function renderStats(repo) {
  const c = repo.counts;
  const attention = c.dirty + c.conflicts + c.prunable;
  const cards = [
    { label: 'Worktrees', value: c.worktrees, sub: '隔离工作区', tone: 'blue', icon: 'folder' },
    { label: '活跃分支', value: c.active, sub: `领先 ${repo.baseRef || '主干'}`, tone: 'violet', icon: 'branch' },
    { label: '可清理', value: c.merged, sub: '已合并 / 补丁等价', tone: 'green', icon: 'trash' },
    { label: '需关注', value: attention, sub: '改动 / 冲突 / 失效', tone: attention ? 'amber' : 'plain', icon: 'alert' },
    { label: '交付中', value: c.deliveries, sub: '待交付 / 已交付', tone: 'cyan', icon: 'send' },
    { label: 'Agent 会话', value: repo.sessionCount || 0, sub: 'Claude·Codex·Orca', tone: 'pink', icon: 'robot' },
  ];
  return `<div class="stat-row">${cards
    .map(
      (card) => `<div class="stat-card tone-${card.tone}">
        <div class="stat-icon">${icon(card.icon, 16)}</div>
        <div class="stat-body">
          <div class="stat-value">${card.value}</div>
          <div class="stat-label">${card.label}</div>
          <div class="stat-sub">${esc(card.sub)}</div>
        </div>
      </div>`,
    )
    .join('')}</div>`;
}

function renderAttention(repo) {
  const c = repo.counts;
  const items = [];
  if (c.conflicts) items.push(['conflict', `${c.conflicts} 个工作区存在冲突或进行中的操作`]);
  if (c.dirty) items.push(['warn', `${c.dirty} 个工作区有未提交改动`]);
  if (c.prunable) items.push(['warn', `${c.prunable} 个失效 worktree 记录可清理`]);
  if (!items.length) return '';
  return `<div class="attention">${items
    .map(
      ([tone, text]) =>
        `<span class="attention-chip ${tone}">${icon('alert', 13)}${esc(text)}</span>`,
    )
    .join('')}</div>`;
}

/* ---------------- graph ---------------- */

function graphBranchPriority(repo, branch) {
  const wt = worktreeForBranch(repo, branch.name);
  if (wt && (wt.inProgress || wt.conflicts || wt.dirty)) return 0;
  if (wt && !branch.merged) return 1;
  if (!branch.merged && branch.ahead > 0) return 2;
  if (['ready', 'delivered'].includes(branch.delivery?.status)) return 3;
  if (wt && branch.merged) return 4;
  if (branch.merged) return 5;
  if (branch.delivery && branch.delivery.status !== 'none') return 4;
  return 6;
}

function graphBranches(repo) {
  return repo.branches
    .filter((branch) => {
      if (branch.isBase) return false;
      return (
        branch.checkedOutIn.length > 0 ||
        branch.ahead > 0 ||
        branch.behind > 0 ||
        (branch.sessions && branch.sessions.length > 0) ||
        (branch.delivery && branch.delivery.status !== 'none')
      );
    })
    .sort(
      (a, b) =>
        graphBranchPriority(repo, a) - graphBranchPriority(repo, b) || a.name.localeCompare(b.name),
    );
}

function renderGraph(repo) {
  const branches = graphBranches(repo);
  const detached = repo.worktrees.filter((wt) => !wt.branch && !wt.taskBranch && wt.exists);
  const legend = `<div class="legend">
    <span class="legend-item"><span class="legend-dot lg-active"></span>活跃</span>
    <span class="legend-item"><span class="legend-dot lg-warn"></span>未提交</span>
    <span class="legend-item"><span class="legend-dot lg-danger"></span>冲突/进行中</span>
    <span class="legend-item"><span class="legend-dot lg-merged"></span>已合并</span>
  </div>`;

  if (!branches.length && !detached.length) {
    return `<section class="panel">
      <div class="panel-head">
        <div class="panel-title">${icon('branch', 15)}<span>关系视图</span><span class="count">主干 → 工作区 → 交付</span></div>
        ${legend}
      </div>
      <div style="padding: 18px">
        <div class="graph-empty">主干之外没有需要管理的工作区或分支。启动一个 agent 创建 worktree 后，这里会自动出现。</div>
      </div>
    </section>`;
  }

  const rootChips = [];
  const baseWt = worktreeForBranch(repo, repo.baseBranch);
  if (baseWt?.dirty) rootChips.push(tag('主干工作区有改动', 'amber'));
  if (baseWt?.inProgress) rootChips.push(tag(baseWt.inProgress, 'red'));
  if (!baseWt) rootChips.push(tag('主干未检出到工作区', 'muted'));
  const rootSessions = sortedSessions(baseWt?.sessions || []);

  const rows = [
    ...branches.map((branch) => renderGraphRow(repo, branch)),
    ...detached.map((wt) => renderDetachedRow(repo, wt)),
  ].join('');

  return `<section class="panel">
    <div class="panel-head">
      <div class="panel-title">${icon('branch', 15)}<span>关系视图</span><span class="count">主干 → 工作区/分支 → 交付</span></div>
      ${legend}
    </div>
    <div class="graph">
      <div class="graph-inner">
        <svg class="graph-lines" aria-hidden="true"></svg>
        <div class="graph-root" data-act="open-drawer" data-branch="${esc(baseWt?.taskBranch || repo.baseBranch || '')}" data-wt="${esc(baseWt?.path || '')}" title="点击查看主干工作区详情">
          <div class="root-eyebrow">BASE · ${repo.baseSource === 'override' ? '手动指定' : '自动识别'}</div>
          <div class="root-title" title="${esc(repo.mainPath)}">${esc(repo.name)}</div>
          <div class="root-branch">${icon('branch', 14)}<span title="${esc(repo.baseRef || '')}">${esc(repo.baseRef || '—')}</span>${repo.baseRef && !repo.baseBranch ? '<em>远端</em>' : ''}</div>
          <div class="root-foot"><span>${repo.counts.worktrees} worktrees</span><span>${repo.counts.branches} branches</span></div>
          ${rootChips.length ? `<div class="root-chips">${rootChips.join('')}</div>` : ''}
          ${
            rootSessions.length
              ? `<div class="root-sessions">${uniqueAgentPills(rootSessions)}<span>${rootSessions.length} 会话</span></div>`
              : ''
          }
        </div>
        <div class="graph-rows">${rows}</div>
      </div>
    </div>
  </section>`;
}

function renderOrphanSessions(repo) {
  const list = sortedSessions(repo.orphanSessions || []);
  if (!list.length) return '';
  return `<section class="panel session-panel">
    <div class="panel-head">
      <div class="panel-title">${icon('robot', 15)}<span>未归属工作区的会话</span><span class="count">${list.length}</span></div>
      <div class="legend"><span class="legend-item">对应分支已删除，或会话目录不在当前扫描范围内</span></div>
    </div>
    <div class="panel-body">${sessionCardsHtml(list)}</div>
  </section>`;
}

function branchChips(repo, branch, wt) {
  const chips = [];
  if (wt?.inProgress) chips.push(tag(wt.inProgress, 'red'));
  if (wt?.dirty) chips.push(tag('未提交', 'amber'));
  if (branch) {
    if (branch.ahead > 0) chips.push(tag(`+${branch.ahead}`, 'blue'));
    if (branch.behind > 0) chips.push(tag(`-${branch.behind}`, 'amber'));
    if (branch.merged) chips.push(tag(branch.patchMerged ? '已合入(squash)' : '已合并', 'green'));
    else if (branch.delivery?.status === 'abandoned') chips.push(tag('已放弃', 'red'));
    else if (['ready', 'delivered'].includes(branch.delivery?.status)) {
      chips.push(tag(DELIVERY_LABELS[branch.delivery.status], 'violet'));
    }
    if (!wt) chips.push(tag('无工作区', 'muted'));
  }
  return chips.join('');
}

function gnodeLineClass(wt, branch) {
  if (wt?.inProgress || wt?.conflicts) return 'conflict';
  if (wt?.dirty) return 'dirty';
  if (branch?.merged) return 'merged';
  return 'default';
}

function nodeActionButtons(repo, branch, wt) {
  const buttons = [];
  const branchAttr = branch ? `data-branch="${esc(branch.name)}"` : '';
  const wtAttr = wt ? `data-wt="${esc(wt.path)}"` : '';
  if (branch && !branch.merged && wt?.exists) {
    buttons.push(
      `<button class="btn-mini" data-act="rebase" ${branchAttr} ${wtAttr}>${icon('rebase', 12)}<span>Rebase</span></button>`,
    );
  }
  if (branch && !branch.merged && repo.baseBranch && repo.baseWorktreePath) {
    buttons.push(
      `<button class="btn-mini" data-act="merge" ${branchAttr}>${icon('merge', 12)}<span>合并</span></button>`,
    );
  }
  if ((branch && (wt || branch.merged)) || (!branch && wt)) {
    buttons.push(
      `<button class="btn-mini" data-act="cleanup" ${branchAttr} ${wtAttr}>${icon('trash', 12)}<span>清理</span></button>`,
    );
  }
  if (branch) {
    buttons.push(
      `<button class="btn-mini subtle" data-act="open-drawer" ${branchAttr} ${wtAttr}>${icon('info', 12)}<span>详情</span></button>`,
    );
  }
  return buttons.join('');
}

function renderGraphRow(repo, branch) {
  const wt = worktreeForBranch(repo, branch.name);
  const line = gnodeLineClass(wt, branch);
  const cls =
    line === 'conflict'
      ? 'is-conflict'
      : line === 'dirty'
        ? 'is-dirty'
        : line === 'merged'
          ? 'is-merged'
          : '';
  const commits = branch.recentCommits?.length
    ? branch.recentCommits
    : wt?.recentCommits || [];
  const last = commits[0] || wt?.lastCommit || null;
  const branchChip = '';
  const actions = nodeActionButtons(repo, branch, wt);
  const sessions = wt ? wt.sessions || [] : branch.sessions || [];

  return `<div class="graph-row">
    <article class="gnode ${cls}" data-act="open-drawer" data-branch="${esc(branch.name)}" data-wt="${esc(wt?.path || '')}">
      <div class="gnode-head">
        <div class="gnode-title">
          <span class="gnode-kind">${wt ? `${wt.isMain ? 'MAIN WORKTREE' : 'WORKTREE'}${wt.inProgress ? ` · ${esc(wt.inProgress)}` : ''}` : 'BRANCH'}</span>
          <span class="gnode-name">${esc(branch.name)}${branchChip}</span>
        </div>
        <div class="gnode-chips">${branchChips(repo, branch, wt)}</div>
      </div>
      <div class="gnode-loc">${
        wt
          ? `${esc(wt.name)} <span class="dotsep">·</span> <span class="mono" title="${esc(wt.path)}">${esc(shortPath(wt.path))}</span>`
          : '<span class="muted">没有检出工作区</span>'
      }</div>
      ${renderNodeSessions(sessions, wt?.subagentCount || 0)}
      ${
        last
          ? `<div class="gnode-commit">
              <span class="sha">${esc(last.short || shortSha(last.sha))}</span>
              <span class="commit-subject" title="${esc(last.subject || '')}">${esc(last.subject || '')}</span>
              <span class="commit-meta">${esc(last.author || '')} · ${esc(relTime(last.date))}</span>
            </div>`
          : ''
      }
      <div class="gnode-actions">${actions}</div>
    </article>
    ${renderDeliveryCell(repo, branch)}
  </div>`;
}

function renderDetachedRow(repo, wt) {
  const line = gnodeLineClass(wt, null);
  const cls =
    line === 'conflict'
      ? 'is-conflict'
      : line === 'dirty'
        ? 'is-dirty'
        : line === 'merged'
          ? 'is-merged'
          : '';
  const chips = [];
  if (wt.inProgress) chips.push(tag(wt.inProgress, 'red'));
  if (wt.dirty) chips.push(tag('未提交', 'amber'));
  if (wt.ahead > 0) chips.push(tag(`+${wt.ahead}`, 'blue'));
  if (wt.behind > 0) chips.push(tag(`-${wt.behind}`, 'amber'));
  if (wt.merged) chips.push(tag('已合并', 'green'));
  chips.push(tag('detached HEAD', 'muted'));
  const last = wt.lastCommit;
  const sessions = wt.sessions || [];
  return `<div class="graph-row">
    <article class="gnode ${cls}" data-act="open-drawer" data-wt="${esc(wt.path)}">
      <div class="gnode-head">
        <div class="gnode-title">
          <span class="gnode-kind">WORKTREE</span>
          <span class="gnode-name">detached HEAD</span>
        </div>
        <div class="gnode-chips">${chips.join('')}</div>
      </div>
      <div class="gnode-loc">${esc(wt.name)} <span class="dotsep">·</span> <span class="mono" title="${esc(wt.path)}">${esc(shortPath(wt.path))}</span></div>
      ${renderNodeSessions(sessions, wt.subagentCount || 0)}
      ${
        last
          ? `<div class="gnode-commit">
              <span class="sha">${esc(last.short || shortSha(last.sha))}</span>
              <span class="commit-subject" title="${esc(last.subject || '')}">${esc(last.subject || '')}</span>
              <span class="commit-meta">${esc(last.author || '')} · ${esc(relTime(last.date))}</span>
            </div>`
          : ''
      }
      <div class="gnode-actions">
        <button class="btn-mini" data-act="cleanup" data-wt="${esc(wt.path)}">${icon('trash', 12)}<span>清理</span></button>
      </div>
    </article>
    <div class="gdelivery"><div class="dstatus status-none"><span class="ddot"></span>无关联分支</div></div>
  </div>`;
}

function renderDeliveryCell(repo, branch) {
  const delivery = branch.delivery || { status: 'none' };
  const status = delivery.status || 'none';
  return `<div class="gdelivery">
    <span class="dstatus status-${esc(status)}"><span class="ddot"></span>${esc(DELIVERY_LABELS[status] || status)}</span>
    ${delivery.mrUrl ? `<a class="dlink" href="${esc(delivery.mrUrl)}" target="_blank" rel="noreferrer">${icon('external', 12)} MR</a>` : ''}
    ${delivery.note ? `<div class="dnote" title="${esc(delivery.note)}">${esc(delivery.note)}</div>` : ''}
    <button class="btn-mini" data-act="open-delivery" data-branch="${esc(branch.name)}">${icon('send', 12)}<span>交付设置</span></button>
  </div>`;
}

/* ---------------- branch table ---------------- */

function branchIsActive(repo, branch) {
  return !branch.isBase && !branch.merged && (branch.ahead > 0 || branch.checkedOutIn.length > 0);
}

function tableBranches(repo) {
  const filters = {
    all: () => true,
    active: (branch) => branchIsActive(repo, branch),
    merged: (branch) => branch.merged,
    delivery: (branch) =>
      ['ready', 'delivered', 'abandoned'].includes(branch.delivery?.status),
    sessions: (branch) => (branch.sessions?.length || 0) > 0,
  };
  const predicate = filters[S.filter] || filters.all;
  return [...repo.branches]
    .filter((branch) => !branch.isBase && predicate(branch))
    .sort((a, b) => {
      const pa = graphBranchPriority(repo, a);
      const pb = graphBranchPriority(repo, b);
      return pa - pb || a.name.localeCompare(b.name);
    });
}

function renderBranchTable(repo) {
  const nonBase = repo.branches.filter((branch) => !branch.isBase);
  const counts = {
    all: nonBase.length,
    active: nonBase.filter((branch) => branchIsActive(repo, branch)).length,
    merged: nonBase.filter((branch) => branch.merged).length,
    delivery: nonBase.filter((branch) =>
      ['ready', 'delivered', 'abandoned'].includes(branch.delivery?.status),
    ).length,
    sessions: nonBase.filter((branch) => (branch.sessions?.length || 0) > 0).length,
  };
  const tabs = [
    ['all', '全部'],
    ['active', '活跃'],
    ['merged', '已合并'],
    ['delivery', '已标记交付'],
    ['sessions', '有会话'],
  ];
  const branches = tableBranches(repo);
  const rows = branches
    .map((branch) => {
      const wt = worktreeForBranch(repo, branch.name);
      const sessionCount = branch.sessions?.length || 0;
      const commits = branch.recentCommits?.length ? branch.recentCommits : wt?.recentCommits || [];
      const last = commits[0] || wt?.lastCommit || null;
      const delivery = branch.delivery || { status: 'none' };
      const relation = [];
      if (branch.ahead > 0) relation.push(tag(`+${branch.ahead}`, 'blue'));
      if (branch.behind > 0) relation.push(tag(`-${branch.behind}`, 'amber'));
      if (branch.merged) {
        relation.push(tag(branch.patchMerged ? '已合入(squash)' : '已合并', 'green'));
      }
      if (!relation.length) relation.push(tag('与主干同步', 'muted'));
      const wtAttr = wt ? `data-wt="${esc(wt.path)}"` : '';
      return `<tr class="branch-row ${branch.merged ? 'is-merged' : ''}" data-act="open-drawer" data-branch="${esc(branch.name)}" ${wtAttr}>
        <td>
          <div class="b-name">${esc(branch.name)}</div>
          <div class="b-sub">${
            wt
              ? `${esc(wt.name)}${wt.dirty ? ' · 有未提交改动' : ''}${sessionCount ? ` · ${sessionCount} 会话` : ''}`
              : `${sessionCount ? `${sessionCount} 会话 · ` : ''}未检出工作区`
          }</div>
        </td>
        <td>
          <div class="relation-badges">${relation.join('')}</div>
        </td>
        <td>
          ${
            last
              ? `<div class="commit-inline"><span class="sha">${esc(last.short || shortSha(last.sha))}</span><span title="${esc(last.subject || '')}">${esc(last.subject || '')}</span></div>
                 <div class="b-sub">${esc(last.author || '')} · ${esc(relTime(last.date))}</div>`
              : '<span class="muted">—</span>'
          }
        </td>
        <td><span class="dstatus status-${esc(delivery.status)}"><span class="ddot"></span>${esc(DELIVERY_LABELS[delivery.status] || delivery.status)}</span></td>
        <td>
          <div class="row-actions">
            ${
              !branch.merged && wt?.exists
                ? `<button class="btn-mini" data-act="rebase" data-branch="${esc(branch.name)}" ${wtAttr} title="Rebase 到主干">${icon('rebase', 12)}</button>`
                : ''
            }
            ${
              !branch.merged && repo.baseBranch && repo.baseWorktreePath
                ? `<button class="btn-mini" data-act="merge" data-branch="${esc(branch.name)}" title="合并到主干">${icon('merge', 12)}</button>`
                : ''
            }
            ${
              wt || branch.merged
                ? `<button class="btn-mini" data-act="cleanup" data-branch="${esc(branch.name)}" ${wtAttr} title="清理">${icon('trash', 12)}</button>`
                : ''
            }
            <button class="btn-mini" data-act="open-delivery" data-branch="${esc(branch.name)}" title="交付设置">${icon('send', 12)}</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  return `<section class="panel">
    <div class="panel-head">
      <div class="panel-title">${icon('branch', 15)}<span>全部分支</span><span class="count">主干 ${esc(repo.baseRef || '—')}</span></div>
      <div class="tabs">
        ${tabs
          .map(
            ([id, label]) =>
              `<button class="tab ${S.filter === id ? 'is-active' : ''}" data-act="filter" data-filter="${id}">${label}<span class="tab-count">${counts[id]}</span></button>`,
          )
          .join('')}
      </div>
    </div>
    <div class="table-wrap">
      ${
        rows
          ? `<table class="branch-table">
              <thead><tr><th>分支 / 工作区</th><th>相对主干</th><th>最近提交</th><th>交付</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>`
          : '<div class="table-empty">当前筛选条件下没有分支</div>'
      }
    </div>
  </section>`;
}

/* ---------------- overlays ---------------- */

function renderOverlaysInner() {
  let html = '';
  if (S.drawer) html += renderDrawer();
  if (S.modal) html += renderModal();
  if (S.toast) {
    const toastIcon = S.toast.kind === 'success' ? 'check' : S.toast.kind === 'error' ? 'alert' : 'info';
    html += `<div class="toast toast-${esc(S.toast.kind)}">
      <span class="toast-icon">${icon(toastIcon, 16)}</span>
      <span>${esc(S.toast.message)}</span>
    </div>`;
  }
  return html;
}

function renderOverlays() {
  const el = document.getElementById('overlays');
  if (el) el.innerHTML = renderOverlaysInner();
  else renderAll();
}

function renderDrawer() {
  if (!S.drawer) return '';
  const repo = currentRepo();
  if (!repo) {
    S.drawer = null;
    return '';
  }
  let branch = S.drawer.branch ? branchByName(repo, S.drawer.branch) : null;
  let wt = S.drawer.worktreePath
    ? repo.worktrees.find((item) => item.path === S.drawer.worktreePath)
    : null;
  if (!wt && branch) wt = worktreeForBranch(repo, branch.name);
  if (!branch && !wt) {
    S.drawer = null;
    return '';
  }

  const commits = branch
    ? branch.recentCommits?.length
      ? branch.recentCommits
      : wt?.recentCommits || []
    : wt?.recentCommits || [];
  const chips = branch
    ? branchChips(repo, branch, wt)
    : `${wt?.inProgress ? tag(wt.inProgress, 'red') : ''}${wt?.dirty ? tag('未提交', 'amber') : ''}${tag('detached HEAD', 'muted')}`;

  const commitList = commits.length
    ? `<div class="commit-list">${commits
        .map(
          (commit) => `<div class="commit-item">
            <span class="commit-dot"></span>
            <div>
              <div class="commit-subject">${esc(commit.subject || '')}</div>
              <div class="commit-meta"><span class="mono">${esc(commit.short || shortSha(commit.sha))}</span> · ${esc(commit.author || '')} · <span title="${esc(fullTime(commit.date))}">${esc(relTime(commit.date))}</span></div>
            </div>
          </div>`,
        )
        .join('')}</div>`
    : '<div class="muted" style="font-size: 11.5px">相对主干没有额外提交</div>';

  const drawerSessions = sortedSessions(
    wt?.sessions?.length ? wt.sessions : branch?.sessions || [],
  );
  const drawerSubagents = wt?.subagentCount || 0;
  const sessionSection = `<div class="detail-section">
    <div class="section-title">${icon('robot', 12)} Agent 会话 ${drawerSessions.length ? `<span class="count">${drawerSessions.length}</span>` : ''}</div>
    ${
      drawerSessions.length
        ? sessionCardsHtml(drawerSessions)
        : '<div class="muted" style="font-size: 11.5px">未找到关联的 Claude Code / Codex / Orca 会话</div>'
    }
    ${drawerSubagents ? `<div class="session-subnote">另含 ${drawerSubagents} 个子会话（subagent）</div>` : ''}
  </div>`;

  const worktreeSection = wt
    ? `<div class="detail-section">
        <div class="section-title">${icon('folder', 12)} 工作区</div>
        <div class="field"><div class="field-label">名称</div><div class="field-value">${esc(wt.name)}${wt.isMain ? ' · 主工作区' : ''}</div></div>
        <div class="field"><div class="field-label">路径</div><div class="field-value mono">${esc(wt.path)}</div></div>
        <div class="field">
          <div class="field-label">状态</div>
          <div class="field-value">${
            wt.exists
              ? wt.dirty
                ? `有未提交改动（已暂存 ${wt.staged} · 已修改 ${wt.modified} · 未跟踪 ${wt.untracked}${wt.conflicts ? ` · 冲突 ${wt.conflicts}` : ''}）`
                : '工作区干净'
              : '工作区目录不存在'
          }</div>
        </div>
        ${wt.prunable ? '<div class="alert-box">该 worktree 记录已被标记为可清理（prunable）。</div>' : ''}
        ${
          wt.inProgress
            ? `<div class="alert-box danger">
                <div>工作区正在进行 ${esc(wt.inProgress)} 操作${wt.conflicts ? `，存在 ${wt.conflicts} 个冲突文件` : ''}。</div>
                ${
                  ['rebase', 'merge'].includes(wt.inProgress)
                    ? `<div class="alert-actions"><button class="btn btn-sm btn-danger-ghost" data-act="abort" data-wt="${esc(wt.path)}" data-kind="${esc(wt.inProgress)}">${icon('close', 13)}<span>中止 ${esc(wt.inProgress)}</span></button></div>`
                    : ''
                }
              </div>`
            : ''
        }
        ${
          wt.locked
            ? `<div class="alert-box">工作区被锁定${typeof wt.locked === 'string' ? `：${esc(wt.locked)}` : ''}。</div>`
            : ''
        }
      </div>`
    : `<div class="detail-section">
        <div class="section-title">${icon('folder', 12)} 工作区</div>
        <div class="field"><div class="field-value muted">该分支当前没有检出到任何工作区。</div></div>
      </div>`;

  const delivery = branch?.delivery || null;
  const deliverySection = branch
    ? `<div class="detail-section">
        <div class="section-title">${icon('send', 12)} 交付</div>
        <div class="field">
          <div class="field-label">状态</div>
          <div class="field-value"><span class="dstatus status-${esc(delivery?.status || 'none')}"><span class="ddot"></span>${esc(DELIVERY_LABELS[delivery?.status || 'none'] || '未交付')}</span></div>
        </div>
        ${
          delivery?.mrUrl
            ? `<div class="field"><div class="field-label">MR</div><div class="field-value"><a href="${esc(delivery.mrUrl)}" target="_blank" rel="noreferrer">${esc(delivery.mrUrl)}</a></div></div>`
            : ''
        }
        ${delivery?.note ? `<div class="field"><div class="field-label">备注</div><div class="field-value">${esc(delivery.note)}</div></div>` : ''}
        <button class="btn btn-sm btn-ghost" data-act="open-delivery" data-branch="${esc(branch.name)}">${icon('send', 13)}<span>设置交付状态</span></button>
      </div>`
    : '';

  const actions = [];
  const branchAttr = branch ? `data-branch="${esc(branch.name)}"` : '';
  const wtAttr = wt ? `data-wt="${esc(wt.path)}"` : '';
  if (branch && !branch.merged && wt?.exists) {
    actions.push(
      `<button class="btn btn-sm btn-ghost" data-act="rebase" ${branchAttr} ${wtAttr}>${icon('rebase', 13)}<span>Rebase</span></button>`,
    );
  }
  if (branch && !branch.merged && repo.baseBranch && repo.baseWorktreePath) {
    actions.push(
      `<button class="btn btn-sm btn-ghost" data-act="merge" ${branchAttr}>${icon('merge', 13)}<span>合并到主干</span></button>`,
    );
  }
  if ((branch && (wt || branch.merged)) || (!branch && wt)) {
    actions.push(
      `<button class="btn btn-sm btn-ghost" data-act="cleanup" ${branchAttr} ${wtAttr}>${icon('trash', 13)}<span>清理</span></button>`,
    );
  }
  if (branch) {
    actions.push(
      `<button class="btn btn-sm btn-ghost" data-act="open-delivery" data-branch="${esc(branch.name)}">${icon('send', 13)}<span>交付</span></button>`,
    );
  }

  return `<div class="drawer-scrim" data-act="close-drawer"></div>
    <aside class="drawer" role="dialog" aria-modal="true">
      <header class="drawer-head">
        <div>
          <div class="eyebrow">${branch ? '分支详情' : '工作区详情'}</div>
          <h2>${esc(branch?.name || `${wt.name} · detached HEAD`)}</h2>
        </div>
        <button class="icon-btn" data-act="close-drawer" title="关闭">${icon('close', 18)}</button>
      </header>
      <div class="drawer-body">
        <div class="detail-chips">${chips}</div>
        ${
          branch
            ? `<div class="detail-section">
                <div class="section-title">${icon('branch', 12)} 分支关系</div>
                <div class="field"><div class="field-label">主干基准</div><div class="field-value mono">${esc(repo.baseRef || '—')}</div></div>
                <div class="field"><div class="field-label">相对主干</div><div class="field-value">领先 ${branch.ahead} · 落后 ${branch.behind}</div></div>
                ${branch.upstream ? `<div class="field"><div class="field-label">上游</div><div class="field-value mono">${esc(branch.upstream)}</div></div>` : ''}
                <div class="field"><div class="field-label">最近提交</div><div class="field-value">${esc(branch.subject || '—')} <span class="muted">· ${esc(branch.author || '')} · ${esc(relTime(branch.date))}</span></div></div>
              </div>`
            : ''
        }
        ${worktreeSection}
        ${sessionSection}
        <div class="detail-section">
          <div class="section-title">${icon('history', 12)} 提交（相对主干）</div>
          ${commitList}
        </div>
        ${deliverySection}
        ${actions.length ? `<div class="drawer-actions">${actions.join('')}</div>` : ''}
      </div>
    </aside>`;
}

function renderModal() {
  const modal = S.modal;
  if (!modal) return '';
  if (modal.type === 'confirm') return renderConfirmModal();
  if (modal.type === 'settings') return renderSettingsModal();
  if (modal.type === 'delivery') return renderDeliveryModal();
  if (modal.type === 'history') return renderHistoryModal();
  return '';
}

function modalHeader(title, description, iconName = 'info', danger = false) {
  return `<header class="modal-head">
    <div class="modal-icon ${danger ? 'danger' : ''}">${icon(iconName, 19)}</div>
    <div>
      <h3>${esc(title)}</h3>
      ${description ? `<p>${esc(description)}</p>` : ''}
    </div>
    <button class="icon-btn" data-act="close-modal" title="关闭">${icon('close', 18)}</button>
  </header>`;
}

function renderConfirmModal() {
  const m = S.modal;
  return `<div class="modal-scrim" data-act="close-modal"></div>
    <div class="modal" role="dialog" aria-modal="true">
      ${modalHeader(m.title, m.description, m.icon || 'info', m.danger)}
      <div class="modal-body">
        ${m.lines?.length ? `<div class="confirm-lines">${m.lines.join('')}</div>` : ''}
        ${
          m.warnings?.length
            ? `<div class="warn-box">${m.warnings
                .map(
                  (warning) =>
                    `<div class="warn-line">${icon('alert', 14)}<span>${esc(warning)}</span></div>`,
                )
                .join('')}</div>`
            : ''
        }
        ${
          m.allowForce
            ? `<label class="force-check">
                <input type="checkbox" id="force-check" data-act="force-check" ${S.modalForce ? 'checked' : ''} />
                <span>我确认执行强制操作：可能丢弃未提交的改动、进行中的操作或尚未合并的提交。</span>
              </label>`
            : ''
        }
        ${m.running ? `<div class="modal-running"><span class="spinner"></span>正在执行 git 操作…</div>` : ''}
        ${m.error ? renderActionError(m) : ''}
      </div>
      <footer class="modal-foot">
        <button class="btn btn-ghost" data-act="close-modal" ${m.running ? 'disabled' : ''}>取消</button>
        <button class="btn ${m.danger ? 'btn-danger' : 'btn-primary'}" data-act="confirm-modal" ${m.running ? 'disabled' : ''}>
          ${m.running ? '执行中…' : esc(m.confirmLabel || '确认执行')}
        </button>
      </footer>
    </div>`;
}

function renderActionError(m) {
  const details = m.details || {};
  const abortable = ['rebase', 'merge'].includes(details.inProgress);
  return `<div class="error-box">
    <div class="error-title">${icon('alert', 14)}<span>${esc(m.error || '操作失败')}</span></div>
    ${
      details.conflicts?.length
        ? `<div class="conflict-list"><span>冲突文件：</span>${details.conflicts
            .map((file) => `<code>${esc(file)}</code>`)
            .join('')}</div>`
        : ''
    }
    ${
      details.log
        ? `<details class="log-details"><summary>查看 git 输出</summary><pre>${esc(details.log)}</pre></details>`
        : ''
    }
    ${
      details.needsAbort && abortable && details.worktreePath
        ? `<button class="btn btn-sm btn-danger-ghost" data-act="abort" data-wt="${esc(details.worktreePath)}" data-kind="${esc(details.inProgress)}">${icon('close', 13)}<span>中止 ${esc(details.inProgress)}，恢复原状</span></button>`
        : ''
    }
  </div>`;
}

function renderSessionSourceStats() {
  const info = S.data?.sessionsInfo;
  if (!info) return '';
  const sources = info.sources || {};
  const labels = { claude: 'Claude Code', codex: 'Codex', orca: 'Orca' };
  const parts = [];
  const errors = [];
  for (const key of ['claude', 'codex', 'orca']) {
    const source = sources[key];
    if (!source) continue;
    if (!source.enabled) parts.push(`${labels[key]}：已关闭`);
    else if (source.error) errors.push(`${labels[key]}：${source.error}`);
    else parts.push(`${labels[key]}：${source.loaded ?? 0}`);
  }
  return `<div class="source-stats">
    <div>上次扫描读取 <strong>${esc(info.loaded ?? 0)}</strong> 个会话，匹配到 <strong>${esc(info.matched ?? 0)}</strong> 个${info.subagents ? `，另有 ${esc(info.subagents)} 个子会话` : ''}。</div>
    ${parts.length ? `<div class="source-parts">${parts.map((part) => `<span>${esc(part)}</span>`).join('')}</div>` : ''}
    ${info.error ? `<div class="err">${esc(info.error)}</div>` : ''}
    ${errors.map((error) => `<div class="err">${esc(error)}</div>`).join('')}
  </div>`;
}

function renderSettingsModal() {
  const m = S.modal;
  const sources = m.sessionSources || { claude: true, codex: true, orca: true };
  return `<div class="modal-scrim" data-act="close-modal"></div>
    <div class="modal modal-wide" role="dialog" aria-modal="true">
      ${modalHeader('扫描设置', '自动发现这些根目录下的 git 仓库与 worktrees。扫描会跳过 node_modules、Library、dist 等大目录，也不进入子模块。', 'settings')}
      <div class="modal-body">
        <div class="settings-section">
          <div class="section-label">扫描根目录</div>
          <div class="roots-list">
            ${
              m.roots.length
                ? m.roots
                    .map(
                      (root, index) => `<div class="root-row">
                        ${icon('folder', 15)}
                        <span class="root-path" title="${esc(root)}">${esc(root)}</span>
                        <button class="icon-btn subtle" data-act="remove-root" data-index="${index}" title="移除">${icon('minus', 15)}</button>
                      </div>`,
                    )
                    .join('')
                : '<div class="muted" style="font-size: 11.5px">还没有扫描根目录</div>'
            }
          </div>
          <div class="root-add">
            <input id="add-root-input" type="text" placeholder="输入绝对路径，或点击「添加」选择文件夹" value="${esc(m.addValue || '')}" ${m.picking ? 'disabled' : ''} />
            <button class="btn btn-ghost" data-act="add-root" ${m.picking ? 'disabled' : ''}>
              ${m.picking ? `<span class="spinner"></span><span>选择中…</span>` : `${icon('plus', 14)}<span>添加</span>`}
            </button>
          </div>
        </div>
        <div class="settings-section">
          <div class="section-label">扫描深度</div>
          <div class="depth-row">
            <input id="max-depth-input" type="number" min="1" max="12" value="${esc(m.maxDepth ?? 6)}" />
            <span>层目录（默认 6，越大越慢）</span>
          </div>
        </div>
        <div class="settings-section">
          <div class="section-label">Agent 会话来源</div>
          <label class="check-row">
            <input id="src-claude" type="checkbox" ${sources.claude !== false ? 'checked' : ''} />
            <span><strong>Claude Code</strong><em>~/.claude/projects 下的主会话</em></span>
          </label>
          <label class="check-row">
            <input id="src-codex" type="checkbox" ${sources.codex !== false ? 'checked' : ''} />
            <span><strong>Codex</strong><em>~/.codex/sessions 与 session_index.jsonl</em></span>
          </label>
          <label class="check-row">
            <input id="src-orca" type="checkbox" ${sources.orca !== false ? 'checked' : ''} />
            <span><strong>Orca</strong><em>Application Support/Orca 的 agent_session_records</em></span>
          </label>
          <div class="settings-note">只读取会话的 cwd、分支、标题、时间等元数据来关联 worktree，不修改会话文件、不上传内容。可用环境变量 <code>ATLAS_CLAUDE_DIR</code>、<code>ATLAS_CODEX_HOME</code>、<code>ATLAS_ORCA_DIR</code> 覆盖默认路径。</div>
          ${renderSessionSourceStats()}
        </div>
        ${m.error ? `<div class="error-box"><div class="error-title">${icon('alert', 14)}<span>${esc(m.error)}</span></div></div>` : ''}
      </div>
      <footer class="modal-foot">
        <button class="btn btn-ghost" data-act="close-modal" ${m.running ? 'disabled' : ''}>取消</button>
        <button class="btn btn-primary" data-act="save-settings" ${m.running || m.picking ? 'disabled' : ''}>${m.running ? '保存并扫描中…' : '保存并重新扫描'}</button>
      </footer>
    </div>`;
}

function renderDeliveryModal() {
  const m = S.modal;
  const repo = currentRepo();
  const branch = repo ? branchByName(repo, m.branch) : null;
  if (!repo || !branch) {
    return `<div class="modal-scrim" data-act="close-modal"></div>
      <div class="modal" role="dialog" aria-modal="true">
        ${modalHeader('交付设置', '分支已不存在，可能已被清理。', 'send')}
        <div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">关闭</button></div>
      </div>`;
  }
  const delivery = branch.delivery || { status: 'none', mrUrl: null, note: null };
  const form = m.form || {
    status: delivery.status || 'none',
    mrUrl: delivery.mrUrl || '',
    note: delivery.note || '',
  };
  const links = compareUrls(repo, branch.name);
  const options = DELIVERY_ORDER.map(
    (status) =>
      `<option value="${status}" ${form.status === status ? 'selected' : ''}>${DELIVERY_LABELS[status]}</option>`,
  ).join('');

  return `<div class="modal-scrim" data-act="close-modal"></div>
    <div class="modal" role="dialog" aria-modal="true">
      ${modalHeader(`交付 · ${branch.name}`, '记录交付状态、关联 MR 链接，并可直接推送分支或打开远端对比页。', 'send')}
      <div class="modal-body">
        <div class="form-field">
          <label for="delivery-status">交付状态</label>
          <select id="delivery-status" ${m.running ? 'disabled' : ''}>${options}</select>
        </div>
        <div class="form-field">
          <label for="delivery-mr">MR 链接</label>
          <input id="delivery-mr" type="url" placeholder="https://..." value="${esc(form.mrUrl || '')}" ${m.running ? 'disabled' : ''} />
        </div>
        <div class="form-field">
          <label for="delivery-note">备注</label>
          <textarea id="delivery-note" rows="3" placeholder="可选，例如 MR 标题或说明" ${m.running ? 'disabled' : ''}>${esc(form.note || '')}</textarea>
        </div>
        ${
          delivery.status === 'merged'
            ? '<div class="info-box">该分支已合入主干，系统会自动显示为“已合并”。你仍可补充 MR 链接与备注。</div>'
            : ''
        }
        <div class="delivery-links">
          ${
            links.compare
              ? `<button class="btn btn-ghost btn-sm" data-act="copy-link" data-url="${esc(links.compare)}">${icon('copy', 13)}<span>复制对比链接</span></button>
                 <a class="btn btn-ghost btn-sm" href="${esc(links.compare)}" target="_blank" rel="noreferrer">${icon('external', 13)}<span>打开对比</span></a>`
              : ''
          }
          ${
            links.createMr && repo.provider === 'gitlab'
              ? `<a class="btn btn-ghost btn-sm" href="${esc(links.createMr)}" target="_blank" rel="noreferrer">${icon('link', 13)}<span>打开 MR 创建页</span></a>`
              : ''
          }
          ${
            repo.remotes.length
              ? `<button class="btn btn-ghost btn-sm" data-act="delivery-push" ${m.running ? 'disabled' : ''}>${icon('arrow-up', 13)}<span>${m.running ? '推送中…' : '推送到远端'}</span></button>`
              : ''
          }
        </div>
        ${m.running ? `<div class="modal-running"><span class="spinner"></span>正在执行…</div>` : ''}
        ${
          m.error
            ? `<div class="error-box"><div class="error-title">${icon('alert', 14)}<span>${esc(m.error)}</span></div>${m.details?.log ? `<details class="log-details"><summary>查看 git 输出</summary><pre>${esc(m.details.log)}</pre></details>` : ''}</div>`
            : ''
        }
      </div>
      <footer class="modal-foot">
        <button class="btn btn-ghost" data-act="close-modal" ${m.running ? 'disabled' : ''}>关闭</button>
        <button class="btn btn-primary" data-act="delivery-save" ${m.running ? 'disabled' : ''}>${m.running ? '保存中…' : '保存交付状态'}</button>
      </footer>
    </div>`;
}

function renderHistoryModal() {
  const items = [...(S.data?.history || [])].reverse();
  return `<div class="modal-scrim" data-act="close-modal"></div>
    <div class="modal modal-wide" role="dialog" aria-modal="true">
      ${modalHeader('操作记录', '最近 100 条由本控制台发起的 git 操作与结果。', 'history')}
      <div class="modal-body">
        <div class="history-list">
          ${
            items.length
              ? items
                  .map(
                    (item) => `<div class="history-item ${item.ok ? 'ok' : 'fail'}">
                      <div class="h-top">
                        <span class="h-status">${icon(item.ok ? 'check' : 'close', 12)}</span>
                        <span class="h-action">${esc(ACTION_LABELS[item.action] || item.action)}</span>
                        <span class="h-repo">${esc(item.repoName || '')}</span>
                        <span class="h-target" title="${esc(item.target || '')}">${esc(item.target || '')}</span>
                        <span class="h-time" title="${esc(fullTime(item.at))}">${esc(relTime(item.at))}</span>
                      </div>
                      <div class="h-msg">${esc(item.message || '')}</div>
                      ${
                        item.log
                          ? `<details class="log-details"><summary>查看输出</summary><pre>${esc(item.log)}</pre></details>`
                          : ''
                      }
                    </div>`,
                  )
                  .join('')
              : '<div class="muted" style="font-size: 12px; padding: 14px 0">还没有操作记录</div>'
          }
        </div>
      </div>
      <footer class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">关闭</button></footer>
    </div>`;
}

/* ---------------- graph connector drawing ---------------- */

function drawGraphLines() {
  const graph = document.querySelector('.graph');
  if (!graph) return;
  const inner = graph.querySelector('.graph-inner');
  const svg = graph.querySelector('.graph-lines');
  const root = graph.querySelector('.graph-root');
  if (!inner || !svg || !root) return;
  const style = getComputedStyle(svg);
  if (style.display === 'none') {
    svg.innerHTML = '';
    return;
  }
  const box = inner.getBoundingClientRect();
  const rootRect = root.getBoundingClientRect();
  const x1 = rootRect.right - box.left;
  const y1 = rootRect.top - box.top + rootRect.height / 2;
  const paths = [];

  for (const row of graph.querySelectorAll('.graph-row')) {
    const node = row.querySelector('.gnode');
    if (!node) continue;
    const nodeRect = node.getBoundingClientRect();
    const x2 = nodeRect.left - box.left;
    const y2 = nodeRect.top - box.top + nodeRect.height / 2;
    const lineClass = node.classList.contains('is-conflict')
      ? 'conflict'
      : node.classList.contains('is-dirty')
        ? 'dirty'
        : node.classList.contains('is-merged')
          ? 'merged'
          : 'default';
    const dx = Math.max(30, (x2 - x1) * 0.45);
    paths.push(
      `<path class="gl gl-${lineClass}" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`,
    );
    paths.push(
      `<circle class="gl-dot gl-${lineClass}" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3"/>`,
    );
    const delivery = row.querySelector('.gdelivery');
    if (delivery) {
      const deliveryRect = delivery.getBoundingClientRect();
      const dx1 = nodeRect.right - box.left;
      const dy1 = nodeRect.top - box.top + nodeRect.height / 2;
      const dx2 = deliveryRect.left - box.left;
      const dy2 = deliveryRect.top - box.top + deliveryRect.height / 2;
      const gap = Math.max(12, (dx2 - dx1) * 0.5);
      paths.push(
        `<path class="gl gl-delivery" d="M ${dx1.toFixed(1)} ${dy1.toFixed(1)} C ${(dx1 + gap).toFixed(1)} ${dy1.toFixed(1)}, ${(dx2 - gap).toFixed(1)} ${dy2.toFixed(1)}, ${dx2.toFixed(1)} ${dy2.toFixed(1)}"/>`,
      );
    }
  }

  svg.setAttribute('viewBox', `0 0 ${Math.max(1, box.width)} ${Math.max(1, box.height)}`);
  svg.innerHTML = paths.join('');
}

/* ---------------- rendering entry ---------------- */

function renderAll() {
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = `${renderTopbar()}
    <div class="workspace">
      ${renderSidebar()}
      ${renderMain()}
    </div>
    <div id="overlays">${renderOverlaysInner()}</div>`;
  requestAnimationFrame(() => {
    drawGraphLines();
  });
}

function updateProjectList() {
  const list = document.getElementById('project-list');
  if (list) list.innerHTML = renderProjectList();
  const count = document.getElementById('project-count');
  if (count) count.textContent = String(visibleRepos().length);
}

function schedulePoll() {
  clearTimeout(S.pollTimer);
  if (!S.data?.scanning) return;
  S.pollTimer = setTimeout(async () => {
    const wasScanning = Boolean(S.data?.scanning);
    try {
      const data = await fetchState();
      S.data = data;
      S.loading = false;
      S.error = null;
      ensureRepoSelection();
      const active = document.activeElement;
      const typing = active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
      const blocking = S.modal || S.drawer || typing;
      if (!blocking || !data.scanning) renderAll();
      if (wasScanning && !data.scanning) toast('扫描完成', 'success');
      schedulePoll();
    } catch {
      schedulePoll();
    }
  }, 1200);
}

/* ---------------- actions & modals ---------------- */

async function doScan() {
  if (S.busy) return;
  S.busy = 'scan';
  renderAll();
  try {
    const data = await postJson('/api/scan', {});
    S.data = data;
    S.loading = false;
    S.error = null;
    ensureRepoSelection();
  } catch (error) {
    toast(`扫描失败：${error.message}`, 'error');
  } finally {
    S.busy = null;
    renderAll();
    schedulePoll();
  }
}

async function reload() {
  S.loading = true;
  S.error = null;
  renderAll();
  try {
    const data = await fetchState();
    S.data = data;
    S.loading = false;
    ensureRepoSelection();
  } catch (error) {
    S.error = error.message;
    S.loading = false;
  }
  renderAll();
  schedulePoll();
}

function selectRepo(id) {
  if (!id || id === S.selectedRepoId) return;
  S.selectedRepoId = id;
  S.drawer = null;
  S.filter = 'all';
  try {
    localStorage.setItem('atlas.repo', id);
  } catch {
    /* ignore */
  }
  try {
    const url = new URL(location.href);
    url.searchParams.set('repo', id);
    url.searchParams.delete('branch');
    history.replaceState(null, '', url);
  } catch {
    /* ignore */
  }
  renderAll();
}

function openDrawer({ branch = null, worktreePath = null }) {
  S.drawer = { branch, worktreePath };
  renderOverlays();
}

function openSettings() {
  S.modal = {
    type: 'settings',
    roots: [...(S.data?.config?.roots || [])],
    maxDepth: S.data?.config?.maxDepth ?? 6,
    sessionSources: {
      ...(S.data?.config?.sessionSources || { claude: true, codex: true, orca: true }),
    },
    addValue: '',
    error: null,
    running: false,
    picking: false,
  };
  S.modalForce = false;
  renderOverlays();
}

async function addRoot() {
  const m = S.modal;
  if (!m || m.type !== 'settings' || m.picking || m.running) return;
  const input = document.getElementById('add-root-input');
  const typed = (input?.value || m.addValue || '').trim();
  if (typed) {
    if (!typed.startsWith('/')) {
      m.error = '请输入绝对路径';
      renderOverlays();
      return;
    }
    if (!m.roots.includes(typed)) m.roots.push(typed);
    m.addValue = '';
    m.error = null;
    renderOverlays();
    return;
  }
  const initialDir = m.roots.length ? m.roots[m.roots.length - 1] : '';
  m.picking = true;
  m.error = null;
  renderOverlays();
  try {
    const result = await postJson('/api/pick-directory', { initialDir });
    if (S.modal !== m) return;
    if (result.path && !m.roots.includes(result.path)) {
      m.roots.push(result.path);
      m.addValue = '';
    }
  } catch (error) {
    if (S.modal === m) m.error = error.message || '无法打开文件夹选择器';
  } finally {
    m.picking = false;
    if (S.modal === m) renderOverlays();
  }
}

function openDeliveryModal(branchName) {
  if (!branchName) return;
  S.modal = { type: 'delivery', branch: branchName, error: null, form: null, running: false };
  S.modalForce = false;
  renderOverlays();
}

function openConfirm(options) {
  S.modal = {
    type: 'confirm',
    confirmLabel: '确认执行',
    danger: false,
    allowForce: false,
    icon: 'info',
    warnings: [],
    lines: [],
    running: false,
    error: null,
    details: null,
    ...options,
  };
  S.modalForce = false;
  renderOverlays();
}

function confirmLine(label, valueHtml) {
  return `<div class="confirm-line"><span class="muted">${esc(label)}</span>${valueHtml}</div>`;
}

function confirmRebase(branchName) {
  const repo = currentRepo();
  if (!repo) return;
  const branch = branchByName(repo, branchName);
  if (!branch) return;
  const wt = worktreeForBranch(repo, branchName);
  const warnings = [];
  if (!wt) warnings.push('该分支没有检出的工作区，无法执行 rebase。');
  else if (wt.dirty) warnings.push('工作区有未提交改动，执行前需要先提交或清理。');
  if (branch.behind === 0) warnings.push('分支已经基于最新主干，rebase 可能不会改变提交。');
  const lines = [
    confirmLine('分支', `<span class="mono">${esc(branchName)}</span>`),
    confirmLine('目标', `<span class="mono">${esc(repo.baseRef || '—')}</span>`),
    confirmLine('当前关系', `<span class="chip chip-blue">+${branch.ahead}</span><span class="chip chip-amber">-${branch.behind}</span>`),
  ];
  if (wt) lines.push(confirmLine('工作区', `<span class="mono">${esc(wt.path)}</span>`));
  openConfirm({
    title: `Rebase ${branchName}`,
    description: '把该分支的提交重放到主干最新提交之上，分支历史会被改写。',
    icon: 'rebase',
    lines,
    warnings,
    payload: { action: 'rebase', repoId: repo.id, branch: branchName },
    confirmLabel: '执行 Rebase',
  });
}

function confirmMerge(branchName) {
  const repo = currentRepo();
  if (!repo) return;
  const branch = branchByName(repo, branchName);
  if (!branch) return;
  const baseWt = worktreeForBranch(repo, repo.baseBranch);
  const warnings = [];
  if (!repo.baseBranch) warnings.push('主干分支未在本地检出，无法直接合并。');
  else if (!baseWt) warnings.push('主干分支未在任何工作区检出，无法直接合并。');
  else if (baseWt.dirty) warnings.push('主干工作区有未提交改动，合并前需要先提交或清理。');
  else if (baseWt.inProgress) warnings.push(`主干工作区正在进行 ${baseWt.inProgress} 操作，请先中止。`);
  const lines = [
    confirmLine('源分支', `<span class="mono">${esc(branchName)}</span>`),
    confirmLine('目标主干', `<span class="mono">${esc(repo.baseBranch || repo.baseRef || '—')}</span>`),
    confirmLine('当前关系', `<span class="chip chip-blue">+${branch.ahead}</span><span class="chip chip-amber">-${branch.behind}</span>`),
  ];
  if (baseWt) lines.push(confirmLine('合并位置', `<span class="mono">${esc(baseWt.path)}</span>`));
  openConfirm({
    title: `合并 ${branchName} 到主干`,
    description: '在检出主干的干净工作区执行 git merge --no-ff，生成一个合并提交。',
    icon: 'merge',
    lines,
    warnings,
    payload: { action: 'merge', repoId: repo.id, branch: branchName },
    confirmLabel: '合并到主干',
  });
}

function confirmCleanup(branchName, worktreePath) {
  const repo = currentRepo();
  if (!repo) return;
  const branch = branchName ? branchByName(repo, branchName) : null;
  const wt = worktreePath
    ? repo.worktrees.find((item) => item.path === worktreePath)
    : worktreeForBranch(repo, branchName);
  if (!branch && !wt) return;
  const targetName = branch?.name || wt?.name || 'worktree';
  const warnings = [];
  const needsForce = Boolean(
    (wt && (wt.dirty || wt.inProgress || wt.locked)) || (branch && !branch.merged),
  );
  if (wt?.dirty) {
    warnings.push(
      `工作区有未提交改动（已暂存 ${wt.staged} · 已修改 ${wt.modified} · 未跟踪 ${wt.untracked}），强制清理会永久丢弃这些改动。`,
    );
  }
  if (branch && !branch.merged) {
    warnings.push(`分支领先主干 ${branch.ahead} 个提交且尚未合并，删除分支会丢失这些提交。`);
  }
  if (wt?.inProgress) warnings.push(`工作区正在进行 ${wt.inProgress} 操作，强制清理会中断它。`);
  if (wt?.locked) warnings.push('工作区处于锁定状态。');
  if (wt && (!wt.exists || wt.prunable)) warnings.push('工作区目录已不存在，只会清理 git 中的 worktree 元数据。');

  const lines = [];
  if (wt) {
    lines.push(confirmLine('工作区', `<span>${esc(wt.name)}</span><span class="mono muted">${esc(wt.path)}</span>`));
  }
  if (branch) {
    lines.push(confirmLine('分支', `<span class="mono">${esc(branch.name)}</span>`));
    lines.push(confirmLine('状态', branch.merged ? '<span class="chip chip-green">已合并</span>' : `<span class="chip chip-amber">未合并 +${branch.ahead}</span>`));
  }
  lines.push(confirmLine('动作', `<span>${wt ? '移除工作区' : ''}${wt && branch ? ' + ' : ''}${branch ? '删除分支' : ''}</span>`));

  openConfirm({
    title: `清理 ${targetName}`,
    description: '移除 worktree 并删除对应分支。已合入主干的分支可以直接清理；未合并或存在改动时需要强制确认。',
    icon: 'trash',
    danger: true,
    lines,
    warnings,
    allowForce: needsForce,
    payload: {
      action: 'cleanup',
      repoId: repo.id,
      worktreePath: wt?.path,
      branch: branch?.name,
      deleteWorktree: Boolean(wt),
      deleteBranch: Boolean(branch),
    },
    confirmLabel: '清理',
  });
}

function confirmAbort(worktreePath, kind) {
  const repo = currentRepo();
  if (!repo || !worktreePath || !kind) return;
  const wt = repo.worktrees.find((item) => item.path === worktreePath);
  openConfirm({
    title: `中止 ${kind} 操作`,
    description: `将执行 git ${kind} --abort，放弃当前冲突解决进度，工作区恢复到操作前状态。`,
    icon: 'close',
    danger: true,
    lines: [
      confirmLine('工作区', `<span>${esc(wt?.name || '')}</span><span class="mono muted">${esc(worktreePath)}</span>`),
      confirmLine('操作', `<span class="mono">${esc(kind)}</span>`),
    ],
    payload: { action: 'abort', repoId: repo.id, worktreePath, kind },
    confirmLabel: '中止操作',
  });
}

function confirmFetch() {
  const repo = currentRepo();
  if (!repo) return;
  openConfirm({
    title: '刷新远端引用',
    description: '执行 git fetch --prune --all，只更新远端跟踪引用，不修改本地工作区和分支。',
    icon: 'refresh',
    lines: [
      confirmLine('项目', `<span>${esc(repo.name)}</span>`),
      confirmLine('远端', `<span class="mono">${esc(repo.remotes.map((remote) => remote.name).join(', ') || '—')}</span>`),
    ],
    payload: { action: 'fetch', repoId: repo.id },
    confirmLabel: '刷新远端',
  });
}

function confirmPush(branchName) {
  const repo = currentRepo();
  if (!repo || !branchName) return;
  openConfirm({
    title: `推送 ${branchName}`,
    description: '执行 git push -u origin <branch>，把本地分支发布到远端。不会强制覆盖远端。',
    icon: 'arrow-up',
    lines: [
      confirmLine('分支', `<span class="mono">${esc(branchName)}</span>`),
      confirmLine('远端', `<span class="mono">${esc(repo.remotes.find((r) => r.name === 'origin')?.name || repo.remotes[0]?.name || '—')}</span>`),
    ],
    payload: { action: 'delivery.push', repoId: repo.id, branch: branchName },
    confirmLabel: '推送',
  });
}

async function confirmModal() {
  const m = S.modal;
  if (!m || m.type !== 'confirm' || m.running) return;
  m.running = true;
  m.error = null;
  m.details = null;
  renderOverlays();
  const payload = { ...m.payload };
  if (m.allowForce && S.modalForce) payload.force = true;
  else delete payload.force;
  const result = await runAction(payload);
  m.running = false;
  if (result.ok) {
    if (m.payload?.action === 'cleanup') S.drawer = null;
    S.modal = null;
    S.modalForce = false;
    toast(result.body.message || '操作成功', 'success');
    renderAll();
  } else {
    m.error = result.body.error || '操作失败';
    m.code = result.body.code;
    m.details = result.body.details || {};
    renderAll();
  }
}

function readDeliveryForm() {
  return {
    status: document.getElementById('delivery-status')?.value || 'none',
    mrUrl: document.getElementById('delivery-mr')?.value || '',
    note: document.getElementById('delivery-note')?.value || '',
  };
}

async function saveDelivery() {
  const m = S.modal;
  const repo = currentRepo();
  if (!m || m.type !== 'delivery' || m.running || !repo) return;
  const form = readDeliveryForm();
  m.form = form;
  m.running = true;
  m.error = null;
  renderOverlays();
  const result = await runAction({
    action: 'delivery.set',
    repoId: repo.id,
    branch: m.branch,
    status: form.status,
    mrUrl: form.mrUrl,
    note: form.note,
  });
  m.running = false;
  if (result.ok) {
    S.modal = null;
    toast(result.body.message || '交付状态已保存', 'success');
    renderAll();
  } else {
    m.error = result.body.error || '保存失败';
    m.details = result.body.details || {};
    renderOverlays();
  }
}

async function pushDelivery() {
  const m = S.modal;
  const repo = currentRepo();
  if (!m || m.type !== 'delivery' || m.running || !repo) return;
  const form = readDeliveryForm();
  m.form = form;
  m.running = true;
  m.error = null;
  renderOverlays();
  const result = await runAction({
    action: 'delivery.push',
    repoId: repo.id,
    branch: m.branch,
  });
  m.running = false;
  if (result.ok) {
    m.error = null;
    m.details = null;
    toast(result.body.message || '推送成功', 'success');
  } else {
    m.error = result.body.error || '推送失败';
    m.details = result.body.details || {};
  }
  renderOverlays();
}

async function saveSettings() {
  const m = S.modal;
  if (!m || m.type !== 'settings' || m.running) return;
  const depthInput = document.getElementById('max-depth-input');
  const addInput = document.getElementById('add-root-input');
  const roots = [...m.roots];
  const pendingRoot = (addInput?.value || m.addValue || '').trim();
  if (pendingRoot) {
    if (!roots.includes(pendingRoot)) roots.push(pendingRoot);
  }
  const maxDepth = Number(depthInput?.value || m.maxDepth || 6);
  if (!Number.isFinite(maxDepth) || maxDepth < 1 || maxDepth > 12) {
    m.error = '扫描深度需在 1-12 之间';
    renderOverlays();
    return;
  }
  m.roots = roots;
  m.maxDepth = maxDepth;
  const sessionSources = { ...(m.sessionSources || {}) };
  for (const key of ['claude', 'codex', 'orca']) {
    const checkbox = document.getElementById(`src-${key}`);
    if (checkbox) sessionSources[key] = checkbox.checked;
  }
  m.sessionSources = sessionSources;
  m.running = true;
  m.error = null;
  renderOverlays();
  try {
    const data = await postJson('/api/config', { roots, maxDepth, sessionSources });
    S.data = data;
    S.loading = false;
    S.error = null;
    ensureRepoSelection();
    S.modal = null;
    toast('扫描设置已保存，正在重新扫描', 'success');
    renderAll();
    schedulePoll();
  } catch (error) {
    m.running = false;
    m.error = error.message;
    renderOverlays();
  }
}

async function handleBaseChange(value) {
  const repo = currentRepo();
  if (!repo) return;
  const result = await runAction({ action: 'setBase', repoId: repo.id, base: value });
  if (result.ok) toast(result.body.message || '主干基准已更新', 'success');
  else toast(result.body.error || '设置失败', 'error');
  renderAll();
}

async function copyText(textValue) {
  if (!textValue) return;
  try {
    await navigator.clipboard.writeText(textValue);
    toast('链接已复制', 'success');
    return;
  } catch {
    /* fall through */
  }
  const area = document.createElement('textarea');
  area.value = textValue;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand('copy');
    toast('链接已复制', 'success');
  } catch {
    toast('复制失败，请手动复制', 'error');
  }
  area.remove();
}

/* ---------------- events ---------------- */

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const el = target?.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'base-select' || act === 'force-check') return;
  if (
    S.data?.scanning &&
    ['rebase', 'merge', 'cleanup', 'abort', 'fetch-remote', 'confirm-modal', 'delivery-save', 'delivery-push'].includes(
      act,
    )
  ) {
    toast('正在扫描仓库，请等待扫描完成后再操作', 'info');
    return;
  }

  switch (act) {
    case 'scan':
      doScan();
      break;
    case 'reload':
      reload();
      break;
    case 'open-settings':
      openSettings();
      break;
    case 'open-history':
      S.modal = { type: 'history' };
      S.modalForce = false;
      renderOverlays();
      break;
    case 'select-repo':
      selectRepo(el.dataset.id);
      break;
    case 'open-drawer':
      openDrawer({
        branch: el.dataset.branch || null,
        worktreePath: el.dataset.wt || null,
      });
      break;
    case 'open-delivery':
      openDeliveryModal(el.dataset.branch);
      break;
    case 'rebase':
      confirmRebase(el.dataset.branch);
      break;
    case 'merge':
      confirmMerge(el.dataset.branch);
      break;
    case 'cleanup':
      confirmCleanup(el.dataset.branch || null, el.dataset.wt || null);
      break;
    case 'abort':
      confirmAbort(el.dataset.wt, el.dataset.kind);
      break;
    case 'fetch-remote':
      confirmFetch();
      break;
    case 'filter':
      S.filter = el.dataset.filter || 'all';
      renderAll();
      break;
    case 'close-modal':
      if (S.modal && !S.modal.running) {
        S.modal = null;
        S.modalForce = false;
        renderOverlays();
      }
      break;
    case 'close-drawer':
      S.drawer = null;
      renderOverlays();
      break;
    case 'confirm-modal':
      confirmModal();
      break;
    case 'add-root':
      addRoot();
      break;
    case 'remove-root':
      if (S.modal?.type === 'settings') {
        S.modal.roots.splice(Number(el.dataset.index), 1);
        renderOverlays();
      }
      break;
    case 'save-settings':
      saveSettings();
      break;
    case 'delivery-save':
      saveDelivery();
      break;
    case 'delivery-push':
      pushDelivery();
      break;
    case 'copy-link':
      copyText(el.dataset.url);
      break;
    default:
      break;
  }
});

document.addEventListener('change', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (target.id === 'base-select') {
    if (S.data?.scanning) {
      toast('正在扫描仓库，请等待扫描完成后再操作', 'info');
      renderAll();
      return;
    }
    handleBaseChange(target.value);
    return;
  }
  if (target.id === 'force-check') {
    S.modalForce = target.checked;
    return;
  }
  if (target.id && target.id.startsWith('src-') && S.modal?.type === 'settings') {
    const key = target.id.slice(4);
    if (['claude', 'codex', 'orca'].includes(key)) {
      S.modal.sessionSources[key] = target.checked;
    }
  }
});

document.addEventListener('input', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (target.id === 'search-input') {
    S.search = target.value;
    updateProjectList();
    return;
  }
  if (target.id === 'add-root-input' && S.modal?.type === 'settings') {
    S.modal.addValue = target.value;
    return;
  }
  if (target.id === 'max-depth-input' && S.modal?.type === 'settings') {
    S.modal.maxDepth = target.value;
    return;
  }
  if (
    S.modal?.type === 'delivery' &&
    ['delivery-status', 'delivery-mr', 'delivery-note'].includes(target.id)
  ) {
    S.modal.form = readDeliveryForm();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target instanceof Element && event.target.id === 'add-root-input') {
    event.preventDefault();
    addRoot();
    return;
  }
  if (event.key !== 'Escape') return;
  if (S.modal) {
    if (!S.modal.running) {
      S.modal = null;
      S.modalForce = false;
      renderOverlays();
    }
  } else if (S.drawer) {
    S.drawer = null;
    renderOverlays();
  }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(drawGraphLines, 120);
});

/* ---------------- boot ---------------- */

async function boot() {
  try {
    const data = await fetchState();
    S.data = data;
    S.loading = false;
    S.error = null;
    applyUrlParams();
    ensureRepoSelection();
  } catch (error) {
    S.error = error.message;
    S.loading = false;
  }
  renderAll();
  schedulePoll();
}

renderAll();
boot();
