import { execFile } from 'node:child_process';
import { httpError, readJson, sendJson } from '../http.mjs';

const THREAD_ID = /^[A-Za-z0-9._-]{4,128}$/;

export async function openSession(req, res) {
  const body = await readJson(req);
  const threadId = typeof body.threadId === 'string' ? body.threadId.trim() : '';
  const childThreadId = typeof body.childThreadId === 'string' ? body.childThreadId.trim() : '';
  const validId = (id) => THREAD_ID.test(id);
  if (!validId(threadId) || (childThreadId && !validId(childThreadId))) {
    throw httpError('无效的会话 ID', 400);
  }
  const openUrl = (url) =>
    new Promise((resolve, reject) => {
      const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
      execFile(command, [url], { timeout: 5000 }, (error) => (error ? reject(error) : resolve()));
    });
  try {
    await openUrl(`codex://threads/${encodeURIComponent(threadId)}`);
    if (childThreadId) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await openUrl(`codex://threads/${encodeURIComponent(childThreadId)}`);
    }
    sendJson(res, 200, { ok: true, opened: childThreadId ? 2 : 1 });
  } catch (error) {
    sendJson(res, 500, { ok: false, error: `无法打开 agent 应用：${error.message}` });
  }
}
