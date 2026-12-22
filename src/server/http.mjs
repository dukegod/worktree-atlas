/** HTTP helpers shared by every route. No domain knowledge lives here. */

export function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export async function readJson(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    throw httpError('Content-Type 必须是 application/json', 415);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) {
      throw httpError('request body too large', 413);
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw httpError('invalid JSON body', 400);
  }
}
