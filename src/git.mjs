import { execFile } from 'node:child_process';

const BASE_ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_PAGER: 'cat',
  LC_ALL: 'C',
  LANG: 'C',
};

/**
 * Run git without a shell. Always resolves with a structured result.
 */
export function runGit(args, { cwd, timeout = 60000, maxBuffer = 32 * 1024 * 1024, env } = {}) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout,
        maxBuffer,
        encoding: 'utf8',
        env: { ...process.env, ...BASE_ENV, ...env },
      },
      (error, stdout, stderr) => {
        if (error) {
          const code = typeof error.code === 'number' ? error.code : 1;
          resolve({
            ok: false,
            code,
            stdout: stdout || '',
            stderr: stderr || error.message || 'git failed',
            killed: Boolean(error.killed),
          });
          return;
        }
        resolve({ ok: true, code: 0, stdout: stdout || '', stderr: stderr || '' });
      },
    );
  });
}

export function gitError(result, fallback = 'git command failed') {
  const text = `${result?.stderr || ''}${result?.stdout || ''}`.trim();
  return text || fallback;
}

export function stripHeads(ref) {
  return String(ref || '').replace(/^refs\/heads\//, '');
}

export function parseWorktreeList(text) {
  const entries = [];
  let cur = null;
  const push = () => {
    if (cur) entries.push(cur);
    cur = null;
  };
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) {
      push();
      continue;
    }
    if (line.startsWith('worktree ')) {
      push();
      cur = {
        path: line.slice('worktree '.length),
        head: null,
        branch: null,
        detached: false,
        bare: false,
        locked: null,
        prunable: null,
      };
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('HEAD ')) cur.head = line.slice('HEAD '.length);
    else if (line.startsWith('branch ')) cur.branch = stripHeads(line.slice('branch '.length));
    else if (line === 'detached') cur.detached = true;
    else if (line === 'bare') cur.bare = true;
    else if (line.startsWith('locked')) cur.locked = line.slice('locked'.length).trim() || true;
    else if (line.startsWith('prunable')) cur.prunable = line.slice('prunable'.length).trim() || true;
  }
  push();
  return entries;
}

export function parseRemotes(text) {
  const map = new Map();
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^(\S+)\t(.+?) \((fetch|push)\)$/);
    if (!m) continue;
    const [, name, url, kind] = m;
    if (!map.has(name)) map.set(name, { name, url, pushUrl: null });
    if (kind === 'push') map.get(name).pushUrl = url;
  }
  return [...map.values()];
}

/** Convert an scp-like or ssh URL to an https web base URL. */
export function remoteToWebUrl(url) {
  let s = String(url || '').trim();
  if (!s) return null;
  if (s.startsWith('git@') || (!s.includes('://') && /^[^@\s]+@[^:\s]+:.+$/.test(s))) {
    const m = s.match(/^[^@]+@([^:]+):(.+)$/);
    if (!m) return null;
    s = `https://${m[1]}/${m[2]}`;
  } else if (s.startsWith('ssh://')) {
    try {
      const u = new URL(s);
      s = `https://${u.host}${u.pathname}`;
    } catch {
      return null;
    }
  } else if (s.startsWith('file://') || s.startsWith('/')) {
    return null;
  } else if (!s.startsWith('http://') && !s.startsWith('https://')) {
    return null;
  }
  try {
    const u = new URL(s);
    u.username = '';
    u.password = '';
    u.search = '';
    u.hash = '';
    return `${u.origin}${u.pathname.replace(/\.git$/, '').replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function webProvider(webUrl) {
  if (!webUrl) return null;
  let host = '';
  try {
    host = new URL(webUrl).hostname.toLowerCase();
  } catch {
    return 'generic';
  }
  if (host === 'github.com' || host.endsWith('.github.com')) return 'github';
  if (host.includes('gitlab') || host.includes('coding')) return 'gitlab';
  return 'generic';
}

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
