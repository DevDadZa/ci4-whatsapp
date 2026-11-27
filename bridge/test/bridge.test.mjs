/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { configFromEnv } from '../src/config.mjs';
import { Manager, ApiError, validateMessage, deadline } from '../src/manager.mjs';
import { createApi } from '../src/http.mjs';
import { incomingEvent, WebhookDelivery } from '../src/webhook.mjs';
import { persistentAuth } from '../src/auth.mjs';
import { BaileysDriver } from '../src/baileys.mjs';
const number = '27821234567';
const config = { apiKey: 'A'.repeat(48), allowedNumbers: [number], webhookSecret: 'B'.repeat(48), webhookUrl: '' };
function setup(overrides = {}) {
  const driver = { starts: 0, sends: 0, async start(callback) { this.starts++; this.callback = callback; }, async stop() {}, async logout() {}, async exists() { return true; }, async send() { this.sends++; return { id: 'test-id' }; }, ...overrides };
  return { driver, manager: new Manager(driver, config, qr => QRCode.toDataURL(qr)) };
}
const text = { number, type: 'text', text: 'Hello \u{1f44b}' };
async function connected(overrides) { const data = setup(overrides); await data.manager.connect(); await data.driver.callback({ connection: 'open' }); return data; }

test('configuration rejects defaults, invalid port, unsafe binding and recipients', () => {
  for (const env of [{}, { BRIDGE_API_KEY: 'replace_with_at_least_32_random_characters' }, { BRIDGE_API_KEY: config.apiKey, BRIDGE_HOST: '0.0.0.0' }, { BRIDGE_API_KEY: config.apiKey, BRIDGE_PORT: 'abc' }, { BRIDGE_API_KEY: config.apiKey, ALLOWED_NUMBERS: '+27821234567' }]) assert.throws(() => configFromEnv(env));
  assert.deepEqual(configFromEnv({ BRIDGE_API_KEY: config.apiKey }).allowedNumbers, []);
  assert.equal(configFromEnv({ BRIDGE_API_KEY: config.apiKey, ALLOWED_NUMBERS: ` ${number}, ` }).allowedNumbers[0], number);
});
test('webhook URL and independent secret validation', () => {
  const env = { BRIDGE_API_KEY: config.apiKey, WEBHOOK_SECRET: config.webhookSecret };
  for (const url of ['', 'http://example.com/callback', 'https://u:p@example.com/', 'https://example.com/?secret=1', 'https://example.com/#x', 'file:///tmp/a']) assert.throws(() => configFromEnv({ ...env, WEBHOOK_URL: url }));
  assert.throws(() => configFromEnv({ ...env, WEBHOOK_URL: 'https://example.com/', WEBHOOK_SECRET: config.apiKey }));
  assert.equal(configFromEnv({ ...env, WEBHOOK_URL: 'http://127.0.0.1/callback', WEBHOOK_ALLOW_LOOPBACK_HTTP: 'true' }).webhookUrl, 'http://127.0.0.1/callback');
});
test('starts explicitly and duplicate connect does not create sockets', async () => {
  const { manager, driver } = setup(); assert.equal(manager.status().state, 'idle');
  await Promise.all([manager.connect(), manager.connect()]); assert.equal(driver.starts, 1); assert.equal(manager.state, 'connecting'); await manager.stop();
});
test('QR PNG rendering and clearing after linking', async () => {
  const { manager, driver } = setup(); await manager.connect(); await driver.callback({ qr: 'test-only-not-a-real-whatsapp-qr' });
  assert.equal(manager.state, 'qr'); assert.match(manager.qrData().dataUrl, /^data:image\/png;base64,iVBOR/);
  assert.ok(manager.qrData().expiresIn <= 45); await driver.callback({ connection: 'open' });
  assert.throws(() => manager.qrData(), /qr_unavailable/); assert.equal(manager.state, 'connected'); await manager.stop();
});
test('expired QR denied', async () => {
  const { manager, driver } = setup(); await manager.connect(); await driver.callback({ qr: 'test' }); manager.qrAt -= 46000;
  assert.throws(() => manager.qrData(), /qr_unavailable/); await manager.stop();
});
test('stale socket events ignored after logout', async () => {
  const { manager, driver } = await connected(); const old = driver.callback;
  await manager.logout(); await manager.connect(); await old({ qr: 'stale' }); assert.equal(manager.state, 'connecting'); await manager.stop();
});
test('late QR rendering cannot overwrite connected state', async () => {
  const { manager, driver } = setup(); let done; manager.renderQr = () => new Promise(resolve => { done = resolve; });
  await manager.connect(); const pending = driver.callback({ qr: 'late' }); await driver.callback({ connection: 'open' }); done('data:image/png;base64,late'); await pending;
  assert.equal(manager.state, 'connected'); assert.equal(manager.qr, null); await manager.stop();
});
test('logged out and terminal disconnects do not reconnect', async () => {
  for (const flag of ['loggedOut', 'terminal']) {
    const { manager, driver } = await connected(); await driver.callback({ connection: 'close', [flag]: true });
    assert.equal(manager.timer, null); assert.equal(manager.state, flag === 'loggedOut' ? 'logged_out' : 'failed'); await manager.stop();
  }
});
test('transient disconnect backoff and shutdown', async () => {
  const { manager, driver } = await connected(); await driver.callback({ connection: 'close' });
  assert.equal(manager.state, 'reconnecting'); assert.ok(manager.timer); assert.equal(manager.qr, null); await manager.stop(); await assert.rejects(manager.connect(), /shutting_down/);
});
test('send validation prevents driver access', async () => {
  const { manager, driver } = setup(); await assert.rejects(manager.send(text), /not_connected/); await manager.connect(); await driver.callback({ connection: 'open' });
  for (const input of [{ ...text, number: '27829999999' }, { ...text, number: '+27821234567' }, { ...text, text: '' }, { ...text, text: 'a'.repeat(4097) }, { ...text, type: 'image' }]) await assert.rejects(manager.send(input), ApiError);
  assert.equal(driver.sends, 0); await manager.stop();
});
test('text and document sent once with message ID', async () => {
  const seen = []; const { manager } = await connected({ async send(body) { seen.push(body); return { id: 'abc' }; } });
  assert.deepEqual(await manager.send(text), { messageId: 'abc' });
  const doc = { number, type: 'document', filename: 'Report.pdf', caption: '', data: Buffer.from('test').toString('base64') };
  await manager.send(doc); assert.deepEqual(seen, [text, doc]); await manager.stop();
});
test('recipient lookup failure never sends', async () => {
  for (const exists of [async () => false, async () => { throw new Error('private detail'); }]) {
    const { manager, driver } = await connected({ exists }); await assert.rejects(manager.send(text), ApiError); assert.equal(driver.sends, 0); assert.equal(manager.sendBlocked, false); await manager.stop();
  }
});
test('ambiguous send failure blocks further sends without retry', async () => {
  const { manager, driver } = await connected({ async send() { this.sends++; throw new Error('private detail'); } });
  await assert.rejects(manager.send(text), e => e.code === 'send_failed' && e.outcomeUnknown); await assert.rejects(manager.send(text), /not_connected/); assert.equal(driver.sends, 1); await manager.stop();
});
test('concurrent send and logout refused while send active', async () => {
  let done; const { manager } = await connected({ send: () => new Promise(resolve => { done = resolve; }) });
  const pending = manager.send(text); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(manager.send(text), /busy/); await assert.rejects(manager.logout(), /busy/); done({ id: 'ok' }); await pending; await manager.stop();
});
test('document validation and Unicode bounds', () => {
  const valid = { number, type: 'document', filename: 'a.pdf', caption: '', data: 'YQ==' };
  for (const body of [{ ...valid, filename: '../secret' }, { ...valid, filename: '.' }, { ...valid, data: '' }, { ...valid, data: '%%%' }, { ...valid, data: 'YR==' }, { ...valid, caption: 'a'.repeat(1025) }, { ...valid, data: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') }]) assert.throws(() => validateMessage(body, [number]), ApiError);
  validateMessage({ ...text, text: '\u{1f44b}'.repeat(4096) }, [number]);
});
test('deadline rejects stalled operations', async () => { await assert.rejects(deadline(new Promise(() => {}), 5), /timeout/); });
test('incoming text filters own messages, groups, unapproved and unresolved LIDs', () => {
  const msg = { key: { id: 'm1', remoteJid: `${number}@s.whatsapp.net`, fromMe: false }, message: { conversation: 'Hello' } };
  assert.equal(incomingEvent(msg, [number]).text, 'Hello');
  for (const key of [{ ...msg.key, fromMe: true }, { ...msg.key, remoteJid: '123@g.us', remoteJidAlt: `${number}@s.whatsapp.net` }, { ...msg.key, remoteJid: '123@lid' }, { ...msg.key, remoteJid: 'status@broadcast' }]) assert.equal(incomingEvent({ ...msg, key }, [number]), null);
  assert.equal(incomingEvent(msg, []), null);
  assert.equal(incomingEvent({ ...msg, key: { ...msg.key, remoteJid: '123@lid', remoteJidAlt: `${number}@s.whatsapp.net` } }, [number]).number, number);
  assert.equal(incomingEvent({ ...msg, message: { imageMessage: {} } }, [number]), null);
});
test('webhook HMAC, deduplication, no redirects or retries', async () => {
  const calls = []; const delivery = new WebhookDelivery({ ...config, webhookUrl: 'https://example.com/hook' }, async (url, options) => { calls.push(options); return new Response('', { status: 503 }); });
  const event = { eventId: 'e1', type: 'message.received', number, text: 'Hello' };
  assert.equal(await delivery.deliver(event), 'failed'); assert.equal(await delivery.deliver(event), 'duplicate'); assert.equal(calls.length, 1);
  const request = calls[0]; const ts = request.headers['X-WhatsApp-Timestamp'];
  assert.equal(request.headers['X-WhatsApp-Signature'], 'sha256=' + createHmac('sha256', config.webhookSecret).update(`${ts}.${request.body}`).digest('hex')); assert.equal(request.redirect, 'error');
});
test('atomic auth persistence, concurrent keys, deletion and corruption', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devdad-wa-auth-'));
  try {
    const auth = await persistentAuth(dir); auth.state.creds.registered = true; await auth.saveCreds();
    await Promise.all([auth.state.keys.set({ session: { a: Buffer.from('key-a') } }), auth.state.keys.set({ session: { b: Buffer.from('key-b') } })]);
    const restored = await persistentAuth(dir); assert.equal(restored.state.creds.registered, true); assert.equal((await restored.state.keys.get('session', ['a'])).a.toString(), 'key-a');
    await restored.state.keys.set({ session: { a: null } }); assert.deepEqual(await restored.state.keys.get('session', ['a']), {});
    await writeFile(join(dir, 'session.json'), '{corrupt'); await assert.rejects(persistentAuth(dir), /corrupt/);
    await writeFile(join(dir, 'session.json'), '{}'); await assert.rejects(persistentAuth(dir), /corrupt/);
    await writeFile(join(dir, 'keep.txt'), 'keep'); await restored.clear(); assert.equal(await readFile(join(dir, 'keep.txt'), 'utf8'), 'keep');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('real Baileys adapter imports without opening a socket on construction', () => { assert.equal(new BaileysDriver(config, new WebhookDelivery(config)).socket, null); });
test('real HTTP API: auth, origin, send, malformed body, methods and safe errors', async t => {
  const { manager } = await connected(); const server = createApi(manager, config); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await manager.stop(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`; const headers = { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' };
  assert.equal((await fetch(base + '/v1/status')).status, 401);
  assert.equal((await fetch(base + '/v1/status', { headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
  const status = await fetch(base + '/v1/status', { headers }); assert.equal(status.headers.get('cache-control'), 'no-store'); assert.equal((await status.json()).state, 'connected');
  assert.equal((await fetch(base + '/v1/messages', { method: 'POST', headers, body: JSON.stringify(text) })).status, 200);
  assert.equal((await fetch(base + '/v1/messages', { method: 'POST', headers, body: '{bad' })).status, 400);
  assert.equal((await fetch(base + '/v1/messages', { method: 'POST', headers: { Authorization: headers.Authorization }, body: '{}' })).status, 415);
  assert.equal((await fetch(base + '/v1/status?key=secret', { headers })).status, 404);
  assert.equal((await fetch(base + '/v1/qr', { headers })).status, 409);
  const failed = await fetch(base + '/v1/messages', { method: 'POST', headers, body: JSON.stringify({ ...text, number: '27829999999' }) }); assert.equal(failed.status, 403); assert.equal((await failed.json()).error, 'recipient_not_allowed');
});



test('late QR cannot return after socket closes or a newer QR arrives', async () => {
  const { manager, driver } = setup(); const renders = []; manager.renderQr = () => new Promise(resolve => renders.push(resolve));
  await manager.connect(); const first = driver.callback({ qr: 'first' }); const second = driver.callback({ qr: 'second' });
  renders[1]('new-qr'); await second; renders[0]('old-qr'); await first; assert.equal(manager.qr, 'new-qr');
  const third = driver.callback({ qr: 'third' }); await driver.callback({ connection: 'close', loggedOut: true }); renders[2]('stale'); await third;
  assert.equal(manager.state, 'logged_out'); assert.equal(manager.qr, null); await manager.stop();
});
test('real adapter maps socket API, persistence, incoming events and logout', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devdad-wa-driver-')); const delivered = []; const updates = []; const sent = [];
  let options, ended = 0, loggedOut = 0;
  const ev = new EventEmitter();
  const socket = { ev, user: { id: 'fake-test-user' }, async onWhatsApp(jid) { assert.equal(jid, `${number}@s.whatsapp.net`); return [{ exists: true }]; }, async sendMessage(jid, content) { sent.push({ jid, content }); return { key: { id: 'fake-result' } }; }, end() { ended++; }, async logout() { loggedOut++; } };
  const driver = new BaileysDriver({ ...config, authDir: dir }, { async deliver(event) { delivered.push(event); return 'sent'; } }, opts => { options = opts; return socket; });
  try {
    await driver.start(async update => { updates.push(update); });
    assert.equal(options.markOnlineOnConnect, false); assert.equal(options.shouldSyncHistoryMessage(), false);
    options.auth.creds.registered = true; ev.emit('creds.update', {}); await driver.saving;
    assert.equal((await persistentAuth(dir)).state.creds.registered, true);
    ev.emit('connection.update', { connection: 'open' }); assert.equal(updates.at(-1).connection, 'open');
    assert.equal(await driver.exists(number), true); assert.deepEqual(await driver.send(text), { id: 'fake-result' });
    await driver.send({ number, type: 'document', filename: 'a.txt', caption: 'Hi', data: 'YQ==' });
    assert.equal(sent[0].content.text, text.text); assert.equal(sent[1].content.document.toString(), 'a'); assert.equal(sent[1].content.fileName, 'a.txt');
    const message = { key: { id: 'm', remoteJid: `${number}@s.whatsapp.net` }, message: { conversation: 'incoming' } };
    ev.emit('messages.upsert', { type: 'append', messages: [message] }); assert.equal(delivered.length, 0);
    ev.emit('messages.upsert', { type: 'notify', messages: [message] }); assert.equal(delivered[0].text, 'incoming');
    ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } }); assert.equal(updates.at(-1).loggedOut, true);
    await driver.logout(); assert.equal(loggedOut, 0); assert.ok(ended >= 1); await assert.rejects(readFile(join(dir, 'session.json')), { code: 'ENOENT' });
  } finally { await driver.stop(); await rm(dir, { recursive: true, force: true }); }
});

// Colossians 3:23 - Whatever you do, work at it with all your heart.
