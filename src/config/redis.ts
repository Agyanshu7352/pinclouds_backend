import Redis from 'ioredis';
// @ts-ignore
import RedisMock from 'ioredis-mock';
import { env } from './env';

let activeClient: any = null;

const realClient = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 1,
  connectTimeout: 2000,
  retryStrategy(times) {
    if (times > 1) return null;
    return 100;
  },
  lazyConnect: true,
});

realClient.on('error', (err) => {
  if (process.env.NODE_ENV === 'development') {
    return;
  }
  console.error('Redis error:', err.message);
});

export async function connectRedis(): Promise<void> {
  try {
    await realClient.connect();
    activeClient = realClient;
    console.log('Connected to Redis');
  } catch (err: any) {
    if (env.NODE_ENV !== 'development') throw new Error('Redis unavailable — set REDIS_URL in your environment');
    console.warn('⚠️  Redis unavailable — using in-memory fallback. Sessions and rate limits will not persist across restarts. Do NOT run with real data in this mode.');
    activeClient = new RedisMock();
  }
}

/**
 * Proxy object that delegates all Redis commands to either the live Redis connection
 * or the in-memory fallback.
 */
export const redis: any = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!activeClient) {
        if (env.NODE_ENV !== 'development') throw new Error('Redis unavailable');
        activeClient = new RedisMock();
      }
      const val = activeClient[prop];
      if (typeof val === 'function') {
        return val.bind(activeClient);
      }
      return val;
    },
  }
);
