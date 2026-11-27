/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import makeWASocket, { makeCacheableSignalKeyStore, DisconnectReason, Browsers } from '@whiskeysockets/baileys';
import pino from 'pino';
import { mkdir, lstat } from 'node:fs/promises';
import { persistentAuth } from './auth.mjs';
import { incomingEvent } from './webhook.mjs';
export class BaileysDriver {
  constructor(config, delivery, createSocket = makeWASocket) { this.createSocket = createSocket; this.config = config; this.delivery = delivery; this.socket = null; this.saving = Promise.resolve(); this.active = 0; this.wasLoggedOut = false; }
  async prepareAuth() {
    await mkdir(this.config.authDir, { recursive: true, mode: 0o700 });
    if ((await lstat(this.config.authDir)).isSymbolicLink()) throw new Error('Auth directory cannot be a symlink.');
  }

  async start(onUpdate) {
    await this.stop(); await this.prepareAuth();
    this.wasLoggedOut = false;
    const generation = ++this.active;
    this.auth = await persistentAuth(this.config.authDir);
    const { state, saveCreds } = this.auth;
    const logger = pino({ level: 'silent' }); // Never log QR, credentials or message payloads.
    const socket = this.createSocket({ auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) }, logger,
      browser: Browsers.ubuntu('DevDad CI4'), markOnlineOnConnect: false, syncFullHistory: false,
      shouldSyncHistoryMessage: () => false, generateHighQualityLinkPreview: false,
      connectTimeoutMs: 20000, defaultQueryTimeoutMs: 10000, fireInitQueries: true });
    this.socket = socket;
    socket.ev.on('creds.update', () => {
      this.saving = this.saving.then(() => saveCreds()).catch(() => {
        if (generation === this.active) { ++this.active; socket.end(new Error('Credential persistence failed')); void onUpdate({ connection: 'close', terminal: true }).catch(() => {}); }
      });
    });
    socket.ev.on('connection.update', update => {
      if (generation !== this.active) return;
      const code = update.lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) this.wasLoggedOut = true;
      const terminal = [DisconnectReason.badSession, DisconnectReason.connectionReplaced, DisconnectReason.multideviceMismatch, DisconnectReason.forbidden].includes(code);
      void onUpdate({ ...update, loggedOut: code === DisconnectReason.loggedOut, terminal }).catch(() => { socket.end(new Error('Connection update failed')); });
    });
    socket.ev.on('messages.upsert', ({ type, messages }) => {
      if (type !== 'notify' || generation !== this.active) return;
      for (const message of messages) {
        const event = incomingEvent(message, this.config.allowedNumbers);
        if (event) void this.delivery.deliver(event).then(result => { if (['failed', 'busy'].includes(result)) console.warn('Incoming webhook not delivered; no automatic retry.'); });
      }
    });
  }
  async exists(number) { const found = await this.socket.onWhatsApp(`${number}@s.whatsapp.net`); return found?.some(x => x.exists) === true; }
  async send(body) {
    const content = body.type === 'text' ? { text: body.text, linkPreview: null } : { document: Buffer.from(body.data, 'base64'), mimetype: 'application/octet-stream', fileName: body.filename, caption: body.caption };
    const result = await this.socket.sendMessage(`${body.number}@s.whatsapp.net`, content);
    return { id: result?.key?.id };
  }
  async logout() {
    const socket = this.socket;
    if (socket?.user && !this.wasLoggedOut) await socket.logout();
    else if (this.auth?.state.creds.registered && !this.wasLoggedOut) throw new Error('Cannot confirm remote unlink while disconnected.');
    await this.stop();
    if (!this.auth) { await this.prepareAuth(); this.auth = await persistentAuth(this.config.authDir); }
    await this.auth.clear();
  }
  async stop() {
    ++this.active;
    if (this.socket) { this.socket.ev.removeAllListeners('connection.update'); this.socket.ev.removeAllListeners('messages.upsert'); this.socket.ev.removeAllListeners('creds.update'); this.socket.end(new Error('Service stopped')); this.socket = null; }
    await this.saving;
    if (this.auth) await this.auth.flush();
  }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
