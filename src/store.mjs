import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export function defaultStore() {
  return {
    version: 1,
    config: {
      roots: [os.homedir()],
      maxDepth: 6,
      baseOverrides: {},
      sessionSources: {
        claude: true,
        codex: true,
        orca: true,
      },
    },
    deliveries: {},
    history: [],
  };
}

function normalizeLoaded(raw) {
  const base = defaultStore();
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    version: 1,
    config: {
      ...base.config,
      ...(data.config && typeof data.config === 'object' ? data.config : {}),
      roots: Array.isArray(data.config?.roots)
        ? data.config.roots.filter((r) => typeof r === 'string' && r.trim())
        : base.config.roots,
      baseOverrides:
        data.config?.baseOverrides && typeof data.config.baseOverrides === 'object'
          ? data.config.baseOverrides
          : {},
      sessionSources: {
        claude: data.config?.sessionSources?.claude !== false,
        codex: data.config?.sessionSources?.codex !== false,
        orca: data.config?.sessionSources?.orca !== false,
      },
    },
    deliveries:
      data.deliveries && typeof data.deliveries === 'object' && !Array.isArray(data.deliveries)
        ? data.deliveries
        : {},
    history: Array.isArray(data.history) ? data.history.slice(-100) : [],
  };
}

export async function loadStore(file) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return normalizeLoaded(JSON.parse(text));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      // A corrupt store should not take the console down; keep a copy and start clean.
      try {
        await fs.copyFile(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        /* ignore */
      }
    }
    return defaultStore();
  }
}

let writeChain = Promise.resolve();

export function saveStore(file, store) {
  const payload = JSON.stringify(store, null, 2);
  writeChain = writeChain
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, payload, 'utf8');
      await fs.rename(tmp, file);
    });
  return writeChain;
}
