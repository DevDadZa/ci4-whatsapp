/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { resolve } from 'node:path';
export function configFromEnv(env = process.env) {
  const key = env.BRIDGE_API_KEY ?? '';
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(key) || key.startsWith('replace_')) throw new Error('Set BRIDGE_API_KEY to a random 32–256 character secret.');
  const host = env.BRIDGE_HOST || '127.0.0.1';
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) && env.BRIDGE_ALLOW_REMOTE_BIND !== 'true') throw new Error('Remote binding requires BRIDGE_ALLOW_REMOTE_BIND=true and a private network.');
  const port = Number(env.BRIDGE_PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid BRIDGE_PORT.');
  const allowedNumbers = (env.ALLOWED_NUMBERS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (allowedNumbers.some(s => !/^[1-9][0-9]{7,14}$/.test(s))) throw new Error('Invalid ALLOWED_NUMBERS. Use international digits.');
  const webhookSecret = env.WEBHOOK_SECRET || '';
  const webhookUrl = env.WEBHOOK_URL || '';
  if (Boolean(webhookSecret) !== Boolean(webhookUrl)) throw new Error('Set both WEBHOOK_URL and WEBHOOK_SECRET or neither.');
  if (webhookUrl) {
    const u = new URL(webhookUrl);
    const localHttp = env.WEBHOOK_ALLOW_LOOPBACK_HTTP === 'true' && u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if ((u.protocol !== 'https:' && !localHttp) || u.username || u.password || u.hash || u.search) throw new Error('Webhook requires HTTPS (or explicit loopback development HTTP), without credentials, query or fragment.');
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(webhookSecret) || webhookSecret === key) throw new Error('Use an independent 32–256 character WEBHOOK_SECRET.');
  }
  return { host, port, apiKey: key, allowedNumbers, authDir: resolve(env.AUTH_DIR || './data/auth'), webhookUrl, webhookSecret };
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
