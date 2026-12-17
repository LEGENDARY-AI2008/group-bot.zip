import Redis from 'ioredis';

// Upstash Redis. Use the rediss:// URL from the Upstash console.
const REDIS_URL = process.env.UPSTASH_REDIS_URL || process.env.REDIS_URL;

export const redis = REDIS_URL
  ? new Redis(REDIS_URL, { maxRetriesPerRequest: 5, enableOfflineQueue: true })
  : null;

redis?.on('error', (err) => console.error('[redis]', err.message));

// Each table is one Redis hash: HSET gb:<table> <field> <json>.
// All data is loaded into memory at startup, so reads stay synchronous and
// writes go to Redis in the background.
const TABLES = ['group_settings', 'flags', 'member_state', 'bot_settings'];
const cache = new Map(TABLES.map((t) => [t, new Map()]));
const hashKey = (table) => `gb:${table}`;
const SEP = '|';

export async function initDb() {
  if (!redis) {
    throw new Error('UPSTASH_REDIS_URL is not set. Add your Upstash Redis URL to the environment.');
  }
  for (const table of TABLES) {
    const all = await redis.hgetall(hashKey(table));
    for (const [field, json] of Object.entries(all)) {
      cache.get(table).set(field, JSON.parse(json));
    }
  }
  console.log('Database ready (Upstash Redis)');
}

function save(table, field, value) {
  cache.get(table).set(field, value);
  redis.hset(hashKey(table), field, JSON.stringify(value)).catch((err) =>
    console.error(`[redis] write to ${table} failed:`, err.message)
  );
}

function remove(table, field) {
  cache.get(table).delete(field);
  redis.hdel(hashKey(table), field).catch((err) =>
    console.error(`[redis] delete from ${table} failed:`, err.message)
  );
}

const ALLOWED = ['welcome_enabled', 'welcome_text', 'goodbye_enabled', 'goodbye_text'];

// ---- group settings ----------------------------------------------------
export function getGroup(bot, jid) {
  const field = [bot, jid].join(SEP);
  let row = cache.get('group_settings').get(field);
  if (!row) {
    row = { bot, jid, welcome_enabled: 0, welcome_text: null, goodbye_enabled: 0, goodbye_text: null };
    save('group_settings', field, row);
  }
  return row;
}

export function setGroupField(bot, jid, field, value) {
  if (!ALLOWED.includes(field)) throw new Error(`Field not allowed: ${field}`);
  const row = getGroup(bot, jid);
  save('group_settings', [bot, jid].join(SEP), { ...row, [field]: value });
}

// ---- flags -------------------------------------------------------------
export function getFlag(bot, jid, key, def = null) {
  const row = cache.get('flags').get([bot, jid, key].join(SEP));
  return row ? row.value : def;
}

export function setFlag(bot, jid, key, value) {
  save('flags', [bot, jid, key].join(SEP), { bot, jid, key, value: String(value) });
}

// ---- member state ------------------------------------------------------
export function getMember(bot, jid, user, kind) {
  const row = cache.get('member_state').get([bot, jid, user, kind].join(SEP));
  return row ? { value: row.value, until: row.until } : undefined;
}

export function setMember(bot, jid, user, kind, value = '', until = 0) {
  save('member_state', [bot, jid, user, kind].join(SEP), {
    bot, jid, user, kind, value: String(value), until,
  });
}

export function delMember(bot, jid, user, kind) {
  remove('member_state', [bot, jid, user, kind].join(SEP));
}

export function clearMembers(bot, jid, kind) {
  for (const [field, row] of cache.get('member_state')) {
    if (row.bot === bot && row.jid === jid && row.kind === kind) remove('member_state', field);
  }
}

export function listMembers(bot, jid, kind) {
  return [...cache.get('member_state').values()]
    .filter((r) => r.bot === bot && r.jid === jid && r.kind === kind)
    .sort((a, b) => (a.user < b.user ? -1 : a.user > b.user ? 1 : 0))
    .map((r) => ({ user: r.user, value: r.value, until: r.until }));
}

// ---- bot settings ------------------------------------------------------
export function getBotSetting(bot, key, def = null) {
  const row = cache.get('bot_settings').get([bot, key].join(SEP));
  return row ? row.value : def;
}

export function setBotSetting(bot, key, value) {
  save('bot_settings', [bot, key].join(SEP), { bot, key, value: String(value) });
}

// ---- menu image (base64 string in Redis) --------------------------------
const menuImageKey = (bot) => `gb:menu_image:${bot}`;

export async function saveMenuImage(bot, buffer) {
  await redis.set(menuImageKey(bot), buffer.toString('base64'));
}

export async function getMenuImage(bot) {
  const b64 = await redis.get(menuImageKey(bot));
  return b64 ? Buffer.from(b64, 'base64') : null;
}
