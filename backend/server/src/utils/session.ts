import { redis } from '../config/redis';
import { env } from '../config/env';
import { generateToken } from './token';
import type { SessionData } from '../types';

const SESSION_PREFIX = 'session:';
const USER_SESSIONS_PREFIX = 'user_sessions:';

/** Create a new server-side session in Redis. Returns the session ID. */
export async function createSession(
  data: Omit<SessionData, 'createdAt' | 'lastActiveAt'>
): Promise<string> {
  const sessionId = generateToken(32);
  const now = new Date().toISOString();

  const sessionData: SessionData = {
    ...data,
    createdAt: now,
    lastActiveAt: now,
  };

  const pipeline = redis.pipeline();

  // Store session data with TTL
  pipeline.set(
    `${SESSION_PREFIX}${sessionId}`,
    JSON.stringify(sessionData),
    'EX',
    env.SESSION_MAX_AGE_SECONDS
  );

  // Track this session in the user's session set (for "logout everywhere")
  pipeline.sadd(`${USER_SESSIONS_PREFIX}${data.userId}`, sessionId);
  pipeline.expire(
    `${USER_SESSIONS_PREFIX}${data.userId}`,
    env.SESSION_MAX_AGE_SECONDS
  );

  await pipeline.exec();

  return sessionId;
}

/** Look up a session by ID. Returns null if expired or missing. */
export async function getSession(
  sessionId: string
): Promise<SessionData | null> {
  const raw = await redis.get(`${SESSION_PREFIX}${sessionId}`);
  if (!raw) return null;
  return JSON.parse(raw) as SessionData;
}

/** Update specific session fields in Redis. */
export async function updateSession(
  sessionId: string,
  partial: Partial<SessionData>
): Promise<void> {
  const session = await getSession(sessionId);
  if (!session) return;

  const changed = await redis.eval(
    "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); redis.call('EXPIRE', KEYS[2], ARGV[3]); return 1",
    2, SESSION_PREFIX + sessionId, USER_SESSIONS_PREFIX + session.userId, JSON.stringify(session),
    JSON.stringify({ ...session, ...partial, lastActiveAt: new Date().toISOString() }), env.SESSION_MAX_AGE_SECONDS
  );
  if (!changed) throw new Error('Session changed during update');
}

/** Refresh the session TTL (sliding expiration). Fire-and-forget. */
export async function refreshSession(sessionId: string): Promise<void> {
  const raw = await redis.get(`${SESSION_PREFIX}${sessionId}`);
  if (!raw) return;

  const data = JSON.parse(raw) as SessionData;
  // EXPIRE cannot recreate a logged-out session or overwrite a concurrent organization switch.
  await redis.multi().expire(SESSION_PREFIX + sessionId, env.SESSION_MAX_AGE_SECONDS)
    .expire(USER_SESSIONS_PREFIX + data.userId, env.SESSION_MAX_AGE_SECONDS).exec();
}

/** Destroy a single session. */
export async function destroySession(sessionId: string): Promise<void> {
  const raw = await redis.get(`${SESSION_PREFIX}${sessionId}`);
  if (!raw) return;

  const data = JSON.parse(raw) as SessionData;
  const pipeline = redis.pipeline();
  pipeline.del(`${SESSION_PREFIX}${sessionId}`);
  pipeline.srem(`${USER_SESSIONS_PREFIX}${data.userId}`, sessionId);
  await pipeline.exec();
}

/** Destroy ALL sessions for a user (password change, suspension, etc.). */
export async function destroyAllUserSessions(userId: string): Promise<void> {
  const sessionIds = await redis.smembers(`${USER_SESSIONS_PREFIX}${userId}`);

  if (sessionIds.length > 0) {
    const pipeline = redis.pipeline();
    for (const sid of sessionIds) {
      pipeline.del(`${SESSION_PREFIX}${sid}`);
    }
    pipeline.del(`${USER_SESSIONS_PREFIX}${userId}`);
    await pipeline.exec();
  }
}
