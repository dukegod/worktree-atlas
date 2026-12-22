import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Project root. The only place that derives it from a module location. */
export const PROJECT_ROOT = path.resolve(MODULE_DIR, '..', '..');

const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));

/** Single source of truth for the version reported by /api/health and /api/state. */
export const VERSION = pkg.version;

/**
 * Resolve runtime configuration from the environment.
 * Called once by the entry point, so callers that inject env (demo, tests)
 * must set it before importing `src/server/index.mjs`.
 */
export function loadConfig(env = process.env) {
  const dataDir = env.ATLAS_DATA_DIR || path.join(PROJECT_ROOT, 'data');
  return {
    version: VERSION,
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 4317),
    webDir: path.join(PROJECT_ROOT, 'web'),
    dataDir,
    storeFile: path.join(dataDir, 'store.json'),
  };
}
