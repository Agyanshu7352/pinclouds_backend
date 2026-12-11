import { NextRequest, NextResponse } from 'next/server';
import Redis from 'ioredis';
import { lookupActor } from './sessionResolver';

type Access = 'admin' | 'organization' | 'recruiter' | 'public' | 'files';
let redis: Redis | undefined;
const local = new Map<string, number>();
let lastWindow = -1;

async function allow(key: string, max: number) {
  const minute = Math.floor(Date.now() / 60000);
  if (!process.env.REDIS_URL) {
    if (process.env.NODE_ENV !== 'development') throw new Error('REDIS_URL required in non-development environments');
    if (minute !== lastWindow) { local.clear(); lastWindow = minute; }
    const count = (local.get(key) || 0) + 1;
    local.set(key, count);
    return count <= max;
  }
  redis ??= new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 2500, commandTimeout: 3000 });
  const count = await redis.eval(
    "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 65) end; return n",
    1, 'next:rate:' + minute + ':' + key
  );
  return Number(count) <= max;
}

export async function guardRoute(req: NextRequest, access: Access) {
  const deny = (status: number, error: string) => NextResponse.json({ error }, {
    status, headers: { 'Cache-Control': 'private, no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) },
  });
  try {
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const origin = req.headers.get('origin');
      if (req.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== process.env.APP_URL)) {
        return deny(403, 'Untrusted request origin');
      }
    }
    const publicRoute = access === 'public' || access === 'files';
    const actor = publicRoute ? null : await lookupActor(req);
    if (!publicRoute && !actor) return deny(401, 'Authentication required');
    if (access === 'admin' && actor?.role !== 'platform_admin') return deny(403, 'Platform administrator required');
    if (access === 'organization' && (!actor?.companyId || actor.membershipRole !== 'ORG_ADMIN')) return deny(403, 'Organization administrator required');
    // A configured ingress must overwrite this header. Otherwise anonymous clients share a quota.
    const ipHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
    const identity = actor?.userId || (ipHeader && req.headers.get(ipHeader)?.slice(0, 64)) || 'anonymous';
    if (!await allow(access + ':' + identity, access === 'public' ? 20 : 180)) return deny(429, 'Too many requests');
    return null;
  } catch {
    return deny(503, 'Request verification temporarily unavailable');
  }
}

