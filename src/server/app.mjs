import http from 'node:http';
import { sendJson } from './http.mjs';
import { createStaticHandler } from './static.mjs';
import { health } from './routes/health.mjs';
import { state } from './routes/state.mjs';
import { pickDirectoryRoute } from './routes/pick-directory.mjs';
import { scan } from './routes/scan.mjs';
import { saveConfig } from './routes/config.mjs';
import { actions } from './routes/actions.mjs';
import { openSession } from './routes/open-session.mjs';

/** method + path → handler. A path hit with another method falls through to 404. */
const ROUTES = [
  ['GET', '/api/health', health],
  ['GET', '/api/state', state],
  ['POST', '/api/pick-directory', pickDirectoryRoute],
  ['POST', '/api/scan', scan],
  ['POST', '/api/config', saveConfig],
  ['POST', '/api/actions', actions],
  ['POST', '/api/open-session', openSession],
];

/**
 * Build the HTTP server: API routes plus static files from `config.webDir`.
 * Pure wiring — all state lives in `atlas`.
 */
export function createApp({ atlas, config }) {
  const serveStatic = createStaticHandler(config.webDir);
  const ctx = { atlas, config };

  async function handleApi(req, res, pathname) {
    const route = ROUTES.find(([method, path]) => path === pathname && method === req.method);
    if (!route) {
      sendJson(res, 404, { ok: false, error: 'API not found' });
      return;
    }
    await route[2](req, res, ctx);
  }

  return http.createServer(async (req, res) => {
    let url = null;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url.pathname);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(req, res, url.pathname);
      } else {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method not allowed');
      }
    } catch (error) {
      const status = error?.status || 500;
      if (url?.pathname?.startsWith('/api/')) {
        sendJson(res, status, { ok: false, error: error?.message || '服务器内部错误' });
      } else {
        res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(error?.message || 'Server error');
      }
    }
  });
}
