import { httpError, readJson, sendJson } from '../http.mjs';

export async function scan(req, res, { atlas }) {
  const body = await readJson(req);
  if (Array.isArray(body.roots)) await atlas.applyRoots(body.roots);
  if (atlas.store.config.roots.length === 0) {
    throw httpError('请先选择扫描目录', 400);
  }
  if (atlas.pendingScans === 0) atlas.runScan({ rediscover: true }).catch(() => {});
  sendJson(res, 200, atlas.statePayload());
}
