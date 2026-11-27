/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
export class ApiError extends Error {
  constructor(code, status = 400, outcomeUnknown = false) { super(code); this.code = code; this.status = status; this.outcomeUnknown = outcomeUnknown; }
}
export function deadline(promise, milliseconds) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), milliseconds); })]).finally(() => clearTimeout(timer));
}
export class Manager {
  constructor(driver, config, renderQr) {
    this.driver = driver; this.config = config; this.renderQr = renderQr;
    this.state = 'idle'; this.qr = null; this.qrAt = 0; this.generation = 0;
    this.busy = false; this.starting = false; this.stopped = false; this.sendBlocked = false;
    this.retry = 0; this.timer = null; this.updateId = 0; this.loggingOut = false;
  }
  status() { return { state: this.state, sendBlocked: this.sendBlocked }; }
  qrData() {
    if (this.state !== 'qr' || !this.qr || Date.now() - this.qrAt > 45000) throw new ApiError('qr_unavailable', 409);
    return { dataUrl: this.qr, expiresIn: Math.max(0, Math.floor((45000 - (Date.now() - this.qrAt)) / 1000)) };
  }
  async connect() {
    if (this.loggingOut) throw new ApiError('busy', 409);
    if (this.stopped) throw new ApiError('shutting_down', 503);
    if (this.starting || ['connected', 'connecting', 'qr'].includes(this.state)) return;
    if (this.sendBlocked) throw new ApiError('operation_failed', 503);
    this.starting = true; this.state = 'connecting'; this.qr = null;
    clearTimeout(this.timer);
    const generation = ++this.generation;
    const onUpdate = async update => {
      if (generation !== this.generation || this.stopped) return;
      const updateId = ++this.updateId;
      if (update.qr) {
        const qr = await this.renderQr(update.qr);
        if (generation !== this.generation || this.stopped || updateId !== this.updateId) return;
        this.qr = qr; this.qrAt = Date.now(); this.state = 'qr';
      }
      if (update.connection === 'open') { this.qr = null; this.state = 'connected'; this.retry = 0; }
      if (update.connection === 'close') {
        this.qr = null;
        if (update.loggedOut) { this.state = 'logged_out'; return; }
        if (update.terminal) { this.state = 'failed'; return; }
        this.state = 'reconnecting';
        const wait = Math.min(60000, 1000 * 2 ** Math.min(this.retry++, 6));
        clearTimeout(this.timer);
        this.timer = setTimeout(() => { this.connect().catch(() => {}); }, wait);
        this.timer.unref?.();
      }
    };
    try { await this.driver.start(onUpdate); }
    catch {
      if (generation === this.generation && !this.stopped) { this.state = 'failed'; this.qr = null; }
      throw new ApiError('operation_failed', 503);
    } finally { this.starting = false; }
  }
  async logout() {
    if (this.starting || this.busy || this.loggingOut) throw new ApiError('busy', 409);
    clearTimeout(this.timer); ++this.generation; this.qr = null; this.state = 'disconnecting';
    this.loggingOut = true;
    const pending = this.driver.logout().finally(() => { this.loggingOut = false; });
    try { await deadline(pending, 10000); this.state = 'idle'; }
    catch { this.state = 'failed'; throw new ApiError('operation_failed', 503); }
  }
  async send(body) {
    if (this.state !== 'connected' || this.sendBlocked || this.stopped) throw new ApiError('not_connected', 409);
    if (this.busy) throw new ApiError('busy', 429);
    validateMessage(body, this.config.allowedNumbers);
    this.busy = true;
    try {
      let exists;
      try { exists = await deadline(this.driver.exists(body.number), 6000); }
      catch { throw new ApiError('operation_failed', 503); }
      if (!exists) throw new ApiError('recipient_not_found', 422);
      try {
        const sent = await deadline(this.driver.send(body), 12000);
        if (!sent?.id) throw new Error('no confirmation');
        return { messageId: sent.id };
      } catch {
        // A timeout cannot cancel a send already handed to WhatsApp. Require an operator restart.
        this.sendBlocked = true;
        throw new ApiError('send_failed', 502, true);
      }
    } finally { this.busy = false; }
  }
  async stop() { this.stopped = true; clearTimeout(this.timer); ++this.generation; this.qr = null; this.state = 'stopped'; await this.driver.stop(); }
}
export function validateMessage(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.number !== 'string' || !/^[1-9][0-9]{7,14}$/.test(body.number)) throw new ApiError('invalid_request');
  if (!allowed.includes(body.number)) throw new ApiError('recipient_not_allowed', 403);
  if (body.type === 'text') {
    if (typeof body.text !== 'string' || !body.text.trim() || [...body.text].length > 4096) throw new ApiError('invalid_request');
  } else if (body.type === 'document') {
    if (typeof body.filename !== 'string' || !/^[\p{L}\p{N} _().-]{1,100}$/u.test(body.filename) || ['.', '..'].includes(body.filename)
      || typeof body.caption !== 'string' || [...body.caption].length > 1024
      || typeof body.data !== 'string' || body.data.length > 6990508 || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)) throw new ApiError('invalid_request');
    const bytes = Buffer.from(body.data, 'base64');
    if (!bytes.length || bytes.length > 5 * 1024 * 1024 || bytes.toString('base64') !== body.data) throw new ApiError('invalid_request');
  } else throw new ApiError('invalid_request');
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
