import { createHash, randomUUID } from 'node:crypto';
import Redis from 'ioredis';

type Entry = { value: unknown; expires: number };
const versionKey = 'pinclouds:cv-cache:v2:generation';
const ttl = 60;
declare global {
  var __cvCache: {
    entries: Map<string, Entry>;
    pending: Map<string, Promise<unknown>>;
    generation: string;
    redis?: Redis;
  } | undefined;
}
const state = globalThis.__cvCache ??= {
  entries: new Map<string, Entry>(), pending: new Map<string, Promise<unknown>>(), generation: randomUUID()
} as NonNullable<typeof globalThis.__cvCache>;

function store() {
  if (!process.env.REDIS_URL) return undefined;
  if (!state.redis) {
    state.redis = new Redis(process.env.REDIS_URL, {
      connectTimeout: 1000, commandTimeout: 1500, maxRetriesPerRequest: 1,
    });
    state.redis.on('error', () => { /* Cache failures fall back to the database. */ });
  }
  return state.redis;
}

export async function cachedSearch<T>(scope: string, params: Record<string, unknown>, load: () => Promise<T>) {
  const redis = store();
  const generation = redis ? await redis.get(versionKey).catch(() => undefined) : state.generation;
  if (generation === undefined) return { value: await load(), cached: false };
  const signature = JSON.stringify(Object.keys(params).sort().map(key => [key, params[key]]));
  const digest = createHash('sha256').update(signature).digest('hex');
  const key = ['pinclouds:cv-cache:v2', scope, generation ?? 'initial', digest].join(':');
  if (redis) {
    try {
      const raw = await redis.get(key);
      if (raw !== null) return { value: JSON.parse(raw) as T, cached: true };
    } catch { return { value: await load(), cached: false }; }
  } else {
    const entry = state.entries.get(key);
    if (entry && entry.expires > Date.now()) return { value: entry.value as T, cached: true };
    state.entries.delete(key);
  }

  const pending = state.pending.get(key);
  if (pending) return { value: await pending as T, cached: false };

  const work = (async () => {
    const value = await load();
    if (redis) {
      await redis.setex(key, ttl, JSON.stringify(value)).catch(() => undefined);
    } else if (state.generation === generation) {
      if (state.entries.size >= 500) state.entries.delete(state.entries.keys().next().value!);
      state.entries.set(key, { value, expires: Date.now() + ttl * 1000 });
    }
    return value;
  })();
  state.pending.set(key, work);
  try { return { value: await work, cached: false }; }
  finally { state.pending.delete(key); }
}

export async function invalidateSearchCache() {
  state.generation = randomUUID();
  state.entries.clear();
  await store()?.set(versionKey, state.generation).catch(() => undefined);
}

