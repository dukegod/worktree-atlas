import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demo = path.join(PROJECT_ROOT, '.demo');

process.env.ATLAS_DATA_DIR ||= path.join(demo, 'data');
process.env.ATLAS_CLAUDE_DIR ||= path.join(demo, 'sessions', 'claude', 'projects');
process.env.ATLAS_CODEX_HOME ||= path.join(demo, 'sessions', 'codex');
process.env.ATLAS_JOYCODE_HOME ||= path.join(demo, 'sessions', 'joycode');
process.env.ATLAS_ORCA_DIR ||= path.join(demo, 'sessions', 'orca');

await import('../src/server/index.mjs');
