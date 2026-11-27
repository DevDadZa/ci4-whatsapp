/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { createHmac, createHash } from 'node:crypto';
export function incomingEvent(message, allowedNumbers) {
  if (message.key?.fromMe || !message.key?.id || !message.message) return null;
  // Never fall back from a group/broadcast to an individual alternate JID.
  const remote = message.key.remoteJid || '';
  if (!remote.endsWith('@s.whatsapp.net') && !remote.endsWith('@lid')) return null;
  const jid = remote.endsWith('@s.whatsapp.net') ? remote : message.key.remoteJidAlt;
  if (typeof jid !== 'string' || !jid.endsWith('@s.whatsapp.net')) return null;
  const number = jid.split('@')[0].split(':')[0];
  if (!allowedNumbers.includes(number)) return null;
  const text = message.message.conversation ?? message.message.extendedTextMessage?.text;
  if (typeof text !== 'string' || !text.trim() || [...text].length > 4096) return null;
  return { type: 'message.received', eventId: createHash('sha256').update(`${number}:${message.key.id}`).digest('hex'), number, text };
}
export class WebhookDelivery {
  constructor(config, fetcher = fetch) { this.config = config; this.fetcher = fetcher; this.pending = 0; this.seen = new Map(); }
  async deliver(event) {
    if (!event || !this.config.webhookUrl) return 'disabled';
    const now = Date.now();
    for (const [id, time] of this.seen) if (now - time > 86400000) this.seen.delete(id);
    if (this.seen.has(event.eventId)) return 'duplicate';
    if (this.pending >= 4) return 'busy';
    if (this.seen.size >= 5000) this.seen.delete(this.seen.keys().next().value);
    this.seen.set(event.eventId, now); this.pending++;
    const timestamp = String(Math.floor(now / 1000));
    const body = JSON.stringify(event);
    const signature = createHmac('sha256', this.config.webhookSecret).update(`${timestamp}.${body}`).digest('hex');
    try {
      const response = await this.fetcher(this.config.webhookUrl, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', 'X-WhatsApp-Timestamp': timestamp, 'X-WhatsApp-Signature': `sha256=${signature}` } });
      await response.body?.cancel();
      return response.ok ? 'sent' : 'failed';
    } catch { return 'failed'; }
    finally { this.pending--; }
  }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
