/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { ApiError } from './manager.mjs';
function authorized(header, key) {
  const got = Buffer.from(header || ''); const wanted = Buffer.from(`Bearer ${key}`);
  return got.length === wanted.length && timingSafeEqual(got, wanted);
}
async function readBody(req) {
  if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) throw new ApiError('invalid_request', 415);
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 7100000) throw new ApiError('invalid_request', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new ApiError('invalid_request'); }
}
export function createApi(manager, config) {
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    // No browser CORS access: the PHP application is the only API consumer.
    const reply = (status, payload) => { res.writeHead(status); res.end(JSON.stringify(payload)); };
    try {
      if (!authorized(req.headers.authorization, config.apiKey)) throw new ApiError('unauthorized', 401);
      if (req.headers.origin) throw new ApiError('unauthorized', 403);
      const route = `${req.method} ${req.url}`;
      let data;
      if (route === 'GET /v1/status') data = manager.status();
      else if (route === 'GET /v1/qr') data = manager.qrData();
      else if (route === 'POST /v1/connect') { await readBody(req); await manager.connect(); data = manager.status(); }
      else if (route === 'POST /v1/logout') { await readBody(req); await manager.logout(); data = manager.status(); }
      else if (route === 'POST /v1/messages') data = await manager.send(await readBody(req));
      else throw new ApiError('invalid_request', 404);
      reply(200, { ok: true, ...data });
    } catch (error) {
      const known = error instanceof ApiError;
      if (!res.headersSent && !res.destroyed) reply(known ? error.status : 500, { ok: false, error: known ? error.code : 'operation_failed', outcomeUnknown: known && error.outcomeUnknown });
    }
  });
  server.requestTimeout = 30000; server.headersTimeout = 10000; server.keepAliveTimeout = 5000;
  return server;
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
