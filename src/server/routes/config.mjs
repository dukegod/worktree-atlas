import { httpError, readJson, sendJson } from '../http.mjs';

export async function saveConfig(req, res, { atlas }) {
  const body = await readJson(req);
  if (Array.isArray(body.roots)) {
    await atlas.applyRoots(body.roots);
  }
  if (body.maxDepth !== undefined) {
    const depth = Number(body.maxDepth);
    if (!Number.isFinite(depth) || depth < 1 || depth > 12) {
      throw httpError('扫描深度需在 1-12 之间', 400);
    }
    atlas.store.config.maxDepth = Math.trunc(depth);
    await atlas.save();
  }
  if (body.sessionSources && typeof body.sessionSources === 'object') {
    for (const key of Object.keys(atlas.store.config.sessionSources)) {
      if (typeof body.sessionSources[key] === 'boolean') {
        atlas.store.config.sessionSources[key] = body.sessionSources[key];
      }
    }
    await atlas.save();
  }
  if (atlas.store.config.roots.length > 0) atlas.runScan({ rediscover: true }).catch(() => {});
  sendJson(res, 200, atlas.statePayload());
}
