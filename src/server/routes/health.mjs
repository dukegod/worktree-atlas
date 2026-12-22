import { sendJson } from '../http.mjs';

export async function health(req, res, { config }) {
  sendJson(res, 200, { ok: true, version: config.version, uptime: process.uptime() });
}
