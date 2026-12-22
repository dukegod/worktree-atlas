import { execFile } from 'node:child_process';
import { httpError, readJson, sendJson } from '../http.mjs';

const CODEX_THREAD_ID = /^[A-Za-z0-9._-]{4,128}$/;
const JOYCODE_THREAD_ID = /^[a-z0-9][a-z0-9._:-]{0,255}$/i;

export async function openSession(req, res) {
  const body = await readJson(req);
  const { agent = 'codex' } = body;
  if (agent !== 'codex' && agent !== 'joycode') {
    throw httpError('不支持的会话来源', 400);
  }
  const scheme = agent === 'joycode' ? 'joycode-cli' : 'codex';
  const idPattern = agent === 'joycode' ? JOYCODE_THREAD_ID : CODEX_THREAD_ID;
  const threadId = typeof body.threadId === 'string' ? body.threadId.trim() : '';
  const childThreadId = typeof body.childThreadId === 'string' ? body.childThreadId.trim() : '';
  if (!idPattern.test(threadId) || (childThreadId && !idPattern.test(childThreadId))) {
    throw httpError('无效的会话 ID', 400);
  }
  const openThread = (id) =>
    new Promise((resolve, reject) => {
      const url = `${scheme}://threads/${encodeURIComponent(id)}`;
      const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
      execFile(command, [url], { timeout: 5000 }, (error) => (error ? reject(error) : resolve()));
    });
  try {
    await openThread(threadId);
    if (childThreadId) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await openThread(childThreadId);
    }
    sendJson(res, 200, { ok: true, opened: childThreadId ? 2 : 1 });
  } catch (error) {
    sendJson(res, 500, { ok: false, error: `无法打开 agent 应用：${error.message}` });
  }
}
