import { loadConfig } from './config.mjs';
import { createAtlas } from './atlas-state.mjs';
import { createApp } from './app.mjs';

/**
 * Entry point: read env, build state, wire routes, listen.
 * Anything that needs to inject env (demo, tests) must do so before importing this file.
 */
const config = loadConfig();
const atlas = await createAtlas({
  storeFile: config.storeFile,
  server: { version: config.version, host: config.host, port: config.port },
});
const server = createApp({ atlas, config });

server.listen(config.port, config.host, () => {
  console.log(`Worktree Atlas running at http://${config.host}:${config.port}`);
  console.log(`  data dir: ${config.dataDir}`);
  console.log(
    `  scan roots: ${atlas.store.config.roots.join(', ') || '未配置（请在页面中选择要扫描的目录）'}`,
  );
});
