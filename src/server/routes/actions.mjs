import { performAction, ActionError } from '../../operations.mjs';
import { scanRepo } from '../../scanner.mjs';
import { httpError, readJson, sendJson } from '../http.mjs';

export async function actions(req, res, { atlas }) {
  if (atlas.pendingScans > 0) {
    throw httpError('正在扫描仓库，请等待扫描完成后再操作', 409);
  }
  const body = await readJson(req);
  const { action, repoId } = body;
  if (!action) throw httpError('缺少 action', 400);
  if (!repoId) throw httpError('缺少 repoId', 400);
  const meta = atlas.cache.metas.find((m) => m.id === repoId);
  if (!meta) {
    throw httpError('项目不存在，请先重新扫描', 404);
  }

  const response = await atlas.withRepoLock(repoId, async () => {
    const repo = await scanRepo(meta, atlas.store);
    let result;
    let httpStatus = 200;
    try {
      const outcome = await performAction({ store: atlas.store, repo, payload: body });
      atlas.pushHistory({
        repoId,
        repoName: meta.name,
        action,
        target: outcome.target || body.branch || body.worktreePath || '',
        ok: true,
        message: outcome.message || '操作成功',
        log: outcome.log || '',
      });
      result = { ok: true, ...outcome };
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
      atlas.pushHistory({
        repoId,
        repoName: meta.name,
        action,
        target: body.branch || body.worktreePath || '',
        ok: false,
        message: error.message,
        log: error.details?.log || '',
      });
      httpStatus = error.status || 400;
      result = {
        ok: false,
        error: error.message,
        code: error.code,
        details: error.details || {},
      };
    }
    await atlas.save();
    await atlas.refreshRepo(meta);
    return { httpStatus, result };
  });

  sendJson(res, response.httpStatus, { ...response.result, state: atlas.statePayload() });
}
