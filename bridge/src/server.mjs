/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { mkdir, open, unlink, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { configFromEnv } from './config.mjs';
import { Manager } from './manager.mjs';
import { createApi } from './http.mjs';
import { BaileysDriver } from './baileys.mjs';
import { WebhookDelivery } from './webhook.mjs';
process.umask(0o077);
const config = configFromEnv();
await mkdir(config.authDir, { recursive: true, mode: 0o700 });
if ((await lstat(config.authDir)).isSymbolicLink()) throw new Error('Auth directory cannot be a symlink.');
const lockPath = join(config.authDir, '.bridge.lock');
let lock;
try { lock = await open(lockPath, 'wx', 0o600); await lock.writeFile(String(process.pid)); }
catch { throw new Error('Auth directory locked. Run only one bridge per session. Remove a stale .bridge.lock only after confirming the previous process is stopped.'); }
const driver = new BaileysDriver(config, new WebhookDelivery(config));
const manager = new Manager(driver, config, qr => QRCode.toDataURL(qr, { width: 320, margin: 2, errorCorrectionLevel: 'M' }));
const server = createApi(manager, config);
let closing = false;
async function shutdown() {
  if (closing) return; closing = true;
  server.close();
  const timer = setTimeout(() => process.exit(1), 15000); timer.unref();
  try { await manager.stop(); } finally { await lock.close(); await unlink(lockPath).catch(() => {}); }
}
process.on('SIGINT', () => { void shutdown(); }); process.on('SIGTERM', () => { void shutdown(); });
server.on('error', () => { console.error('Bridge could not listen. Check host and port.'); void shutdown(); process.exitCode = 1; });
server.listen(config.port, config.host, () => { console.log('DevDad WhatsApp bridge listening. Use the protected CI4 page to link.'); });
// An unlinked account stays idle until an administrator explicitly starts linking.
// Restore an existing session automatically; never print the QR or session contents.
const { access } = await import('node:fs/promises');
try { await access(join(config.authDir, 'session.json')); await manager.connect(); }
catch { /* No saved session or connection failed. Status page allows an explicit retry. */ }

// Colossians 3:23 - Whatever you do, work at it with all your heart.
