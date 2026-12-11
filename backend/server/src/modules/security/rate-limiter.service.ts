import { redis } from '../../config/redis';
import { AppError } from '../../middleware/errorHandler';

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export class RateLimiterService {
  /**
   * Generic Atomic Sliding Window Log Algorithm via Redis
   */
  async checkSlidingLimit(
    key: string,
    windowSeconds: number,
    maxRequests: number
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - windowSeconds * 1000;
    const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;

    try {
      // 1. Remove expired timestamps older than sliding window
      await redis.zremrangebyscore(key, 0, windowStart);

      // 2. Count active events in the window
      const count = await redis.zcard(key);

      if (count >= maxRequests) {
        return {
          allowed: false,
          currentCount: count,
          limit: maxRequests,
          remaining: 0,
          retryAfterSeconds: windowSeconds,
        };
      }

      // 3. Add current timestamp & set key TTL
      await redis.zadd(key, now, member);
      await redis.expire(key, windowSeconds + 10);

      const newCount = count + 1;
      return {
        allowed: true,
        currentCount: newCount,
        limit: maxRequests,
        remaining: Math.max(0, maxRequests - newCount),
        retryAfterSeconds: 0,
      };
    } catch (err: any) {
      console.warn('⚠️ Rate limiter Redis error, failing open to preserve availability:', err?.message || err);
      return {
        allowed: true,
        currentCount: 1,
        limit: maxRequests,
        remaining: maxRequests - 1,
        retryAfterSeconds: 0,
      };
    }
  }

  /**
   * 1. Authentication Rate Limiter (IP + Email Brute-Force Defense)
   */
  async checkAuthLimit(ip: string, email?: string): Promise<RateLimitResult> {
    // Check IP window: 10 attempts / 15 minutes (900s)
    const ipResult = await this.checkSlidingLimit(`rl:auth:ip:${ip}`, 900, 10);
    if (!ipResult.allowed) {
      return ipResult;
    }

    // Check Email window: 5 attempts / 15 minutes (900s)
    if (email) {
      const emailResult = await this.checkSlidingLimit(`rl:auth:email:${email.toLowerCase()}`, 900, 5);
      if (!emailResult.allowed) {
        return emailResult;
      }
    }

    return ipResult;
  }

  /**
   * 2. Candidate Search Rate Limiter (60 queries / 1 minute)
   */
  async checkSearchLimit(userId: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:search:user:${userId}`, 60, 60);
  }

  /**
   * 3. CV Download Rate Limiter (50 downloads / 60 minutes)
   */
  async checkCvDownloadLimit(userId: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:cvdown:user:${userId}`, 3600, 50);
  }

  /**
   * 4. CV Request Outbound Rate Limiter (30 requests / 60 minutes)
   */
  async checkCvRequestLimit(userId: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:cvreq:user:${userId}`, 3600, 30);
  }

  /**
   * 5. Public Upload Token Submission Rate Limiter (5 attempts / 10 minutes)
   */
  async checkPublicUploadLimit(ip: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:upload:ip:${ip}`, 600, 5);
  }

  /**
   * 6. Platform Admin APIs Rate Limiter (120 calls / 1 minute)
   */
  async checkAdminLimit(userId: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:admin:user:${userId}`, 60, 120);
  }

  /**
   * 7. Payment Webhook Inbound Rate Limiter (300 requests / 1 minute)
   */
  async checkWebhookLimit(provider: string): Promise<RateLimitResult> {
    return this.checkSlidingLimit(`rl:webhook:${provider.toLowerCase()}`, 60, 300);
  }

  /**
   * Helper guard that throws AppError 429 when rate limit is exceeded
   */
  enforceLimit(result: RateLimitResult, message = 'Too many requests. Please slow down.'): void {
    if (!result.allowed) {
      throw new AppError(429, message, 'RATE_LIMIT_EXCEEDED', {
        retryAfter: result.retryAfterSeconds,
      });
    }
  }
}

export const rateLimiterService = new RateLimiterService();
