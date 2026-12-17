import pino from 'pino';
import { initAuthCreds, BufferJSON, proto, makeCacheableSignalKeyStore } from '@whiskeysockets/baileys';
import { redis } from './db.js';

// Stores one paired number's WhatsApp login data in a Redis hash, so a restart
// or redeploy does not force a new pairing. Replaces useMultiFileAuthState.
const authKey = (number) => `gb:auth:${number}`;
export const SESSIONS_SET = 'gb:sessions';
const logger = pino({ level: 'silent' });

export async function useRedisAuthState(number) {
  const key = authKey(number);

  const write = (field, value) => redis.hset(key, field, JSON.stringify(value, BufferJSON.replacer));
  const read = async (field) => {
    const raw = await redis.hget(key, field);
    return raw ? JSON.parse(raw, BufferJSON.reviver) : null;
  };
  const remove = (field) => redis.hdel(key, field);

  const creds = (await read('creds')) || initAuthCreds();

  // Baileys' own cache + lock for signal keys. Without it, messages that arrive
  // at the same time race on the same encryption session and fail with
  // "MessageCounterError: Key used already or never filled".
  const keys = makeCacheableSignalKeyStore(
    {
      get: async (type, ids) => {
        const data = {};
        await Promise.all(
          ids.map(async (id) => {
            let value = await read(`${type}-${id}`);
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            data[id] = value;
          })
        );
        return data;
      },
      set: async (data) => {
        const tasks = [];
        for (const category in data) {
          for (const id in data[category]) {
            const value = data[category][id];
            const field = `${category}-${id}`;
            tasks.push(value ? write(field, value) : remove(field));
          }
        }
        await Promise.all(tasks);
      },
    },
    logger
  );

  return {
    state: { creds, keys },
    saveCreds: () => write('creds', creds),
  };
}

export async function clearAuth(number) {
  await redis.del(authKey(number));
  await redis.srem(SESSIONS_SET, number);
}

export async function markRegistered(number) {
  await redis.sadd(SESSIONS_SET, number);
}

export async function listStoredSessions() {
  return redis.smembers(SESSIONS_SET);
}

export async function readCreds(number) {
  const raw = await redis.hget(authKey(number), 'creds');
  return raw ? JSON.parse(raw, BufferJSON.reviver) : null;
}
