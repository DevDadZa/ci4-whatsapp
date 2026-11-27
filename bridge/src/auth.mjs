/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { open, readFile, rename, lstat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
export async function persistentAuth(directory) {
  const target = join(directory, 'session.json');
  let stored;
  try {
    const stat = await lstat(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16 * 1024 * 1024) throw new Error('Invalid auth file.');
    stored = JSON.parse(await readFile(target, 'utf8'), BufferJSON.reviver);
    if (stored.version !== 1 || !stored.creds || !stored.keys || !stored.creds.noiseKey?.private) throw new Error('Invalid auth state.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Auth state is unreadable or corrupt. Restore a backup or explicitly unlink and reset it.');
    stored = { version: 1, creds: initAuthCreds(), keys: {} };
  }
  let writing = Promise.resolve();
  const save = () => {
    const snapshot = JSON.stringify(stored, BufferJSON.replacer);
    if (Buffer.byteLength(snapshot) > 16 * 1024 * 1024) return Promise.reject(new Error('Auth state size limit exceeded.'));
    // Serialize writes and rename on the same volume; a failed write blocks subsequent writes.
    writing = writing.then(async () => {
      const temp = `${target}.tmp`;
      const file = await open(temp, 'w', 0o600);
      try { await file.writeFile(snapshot); await file.sync(); } finally { await file.close(); }
      await rename(temp, target);
    });
    return writing;
  };
  return {
    state: { creds: stored.creds, keys: {
      get: async (type, ids) => {
        const result = {};
        for (const id of ids) {
          let value = stored.keys[type]?.[id];
          if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
          if (value != null) result[id] = value;
        }
        return result;
      },
      set: async changes => {
        for (const [type, items] of Object.entries(changes)) {
          stored.keys[type] ??= {};
          for (const [id, value] of Object.entries(items)) {
            if (value == null) delete stored.keys[type][id]; else stored.keys[type][id] = value;
          }
        }
        await save();
      }
    } },
    saveCreds: save,
    flush: () => writing,
    clear: async () => { await writing; await unlink(target).catch(error => { if (error.code !== 'ENOENT') throw error; }); await unlink(`${target}.tmp`).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  };
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
