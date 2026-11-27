/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { createServer } from 'node:http';
import QRCode from 'qrcode';
import { Manager } from '../src/manager.mjs';
import { createApi } from '../src/http.mjs';
const config = { apiKey: 'T'.repeat(48), allowedNumbers: ['27821234567'] };
const driver = { async start(cb) { if (process.env.FIXTURE_MODE === 'connected') await cb({ connection: 'open' }); else await cb({ qr: 'DEVDAD-OFFLINE-TEST-ONLY' }); }, async stop() {}, async logout() {}, async exists() { return true; }, async send(body) { return { id: 'offline-' + body.type }; } };
const manager = new Manager(driver, config, text => QRCode.toDataURL(text));
const server = process.env.FIXTURE_MODE === 'errors' ? createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  const input = JSON.parse(body || '{}');
  res.setHeader('Content-Type', 'application/json');
  if (input.text === 'invalid-json') { res.end('{bad'); return; }
  if (input.text === 'missing-id') { res.end(JSON.stringify({ ok: true })); return; }
  if (input.text === 'redirect') { res.writeHead(302, { Location: '/must-not-follow' }); res.end('{}'); return; }
  if (input.text === 'rejected') { res.writeHead(403); res.end(JSON.stringify({ ok: false, error: 'recipient_not_allowed', detail: 'private-test-detail' })); return; }
  res.writeHead(502); res.end(JSON.stringify({ ok: false, error: 'send_failed', outcomeUnknown: true, detail: 'private-test-detail' }));
}) : createApi(manager, config);
server.listen(Number(process.env.FIXTURE_PORT || 18787), '127.0.0.1', () => console.log('OFFLINE FIXTURE READY'));
process.on('SIGTERM', () => { void manager.stop(); server.close(); });

// Colossians 3:23 - Whatever you do, work at it with all your heart.
