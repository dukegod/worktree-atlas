import { sendJson } from '../http.mjs';

export async function state(req, res, { atlas }) {
  if (!atlas.cache.data) {
    atlas.cache.data = { generatedAt: null, repos: [] };
    if (atlas.pendingScans === 0 && atlas.store.config.roots.length > 0) {
      atlas.runScan({ rediscover: true }).catch(() => {});
    }
  }
  sendJson(res, 200, atlas.statePayload());
}
