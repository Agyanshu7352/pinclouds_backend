import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis';
import { AppError } from './errorHandler';

interface RateLimitOptions {
  /** Redis key prefix (e.g. "login:ip"). */
  keyPrefix: string;
  /** Window duration in seconds. */
  windowSeconds: number;
  /** Maximum number of requests within the window. */
  maxAttempts: number;
  /** Custom key extractor — defaults to req.ip. */
  keyExtractor?: (req: Request) => string;
  /** Error message shown when limit is exceeded. */
  message?: string;
}

/**
 * Redis-backed fixed-window rate limiter.
 * The API returns 503 when counters are unavailable.
 */
export function rateLimit(options: RateLimitOptions) {
  const {
    keyPrefix,
    windowSeconds,
    maxAttempts,
    keyExtractor,
    message = 'Too many requests. Please try again later.',
  } = options;

  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const keyPart = keyExtractor ? keyExtractor(req) : req.ip || 'unknown';
      const key = `rate:${keyPrefix}:${keyPart}`;

      const current = Number(await redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1, key, windowSeconds
      ));

      if (current > maxAttempts) {
        const ttl = await redis.ttl(key);
        res.setHeader('Retry-After', String(ttl > 0 ? ttl : windowSeconds));
        throw new AppError(429, message, 'RATE_LIMITED', {
          retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
        });
      }

      next();
    } catch (error) {
      if (error instanceof AppError) {
        return next(error);
      }
      next(new AppError(503, 'Rate limiting service unavailable'));
    }
  };
}

// ---------------------------------------------------------------------------
// Helper: hash an email for use as a Redis key (no PII in key names)
// ---------------------------------------------------------------------------

function hashEmail(email: string): string {
  return crypto
    .createHash('sha256')
    .update((typeof email === 'string' ? email : '').toLowerCase().trim())
    .digest('hex')
    .substring(0, 16);
}

// ---------------------------------------------------------------------------
// Pre-configured rate limiters
// ---------------------------------------------------------------------------

export const loginIpRateLimit = rateLimit({
  keyPrefix: 'login:ip',
  windowSeconds: 900, // 15 min
  maxAttempts: 20,
  message: 'Too many login attempts. Please try again later.',
});

export const loginEmailRateLimit = rateLimit({
  keyPrefix: 'login:email',
  windowSeconds: 900,
  maxAttempts: 5,
  keyExtractor: (req) => hashEmail(req.body?.email || ''),
  message: 'Too many login attempts for this account. Please try again later.',
});

export const signupRateLimit = rateLimit({
  keyPrefix: 'signup:ip',
  windowSeconds: 3600, // 1 hour
  maxAttempts: 5,
  message: 'Too many signup attempts. Please try again later.',
});

export const forgotPasswordRateLimit = rateLimit({
  keyPrefix: 'reset',
  windowSeconds: 3600,
  maxAttempts: 3,
  keyExtractor: (req) => hashEmail(req.body?.email || ''),
  message: 'Too many password reset requests. Please try again later.',
});

export const resendVerificationRateLimit = rateLimit({
  keyPrefix: 'verify',
  windowSeconds: 3600,
  maxAttempts: 3,
  keyExtractor: (req) => hashEmail(req.body?.email || ''),
  message: 'Too many verification requests. Please try again later.',
});
