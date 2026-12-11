import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { BillingOwnerType } from '@prisma/client';

export type EnforcementType = 'HARD' | 'SOFT' | 'GRACE';

export class UsageService {
  /**
   * Helper to derive monthly period key in UTC (e.g. '2026-10')
   */
  getPeriodKey(date: Date = new Date()): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  /**
   * 1. High-Performance Quota Gate Check (Deliverable G & M)
   * Resolves in <= 2ms via Redis with graceful fallback to DB.
   */
  async checkQuota(
    ownerType: BillingOwnerType,
    ownerId: string,
    metricKey: string,
    limit: number,
    incrementAmount = 1,
    enforcement: EnforcementType = 'HARD'
  ): Promise<{
    allowed: boolean;
    currentUsage: number;
    limit: number;
    remaining: number;
    warning?: string;
  }> {
    if (limit <= 0) {
      // 0 or negative represents unlimited
      return { allowed: true, currentUsage: 0, limit: 0, remaining: 999999 };
    }

    const periodKey = this.getPeriodKey();
    const cacheKey = `usage:${ownerType.toLowerCase()}:${ownerId}:${metricKey}:${periodKey}`;

    let currentUsage = 0;
    const cachedCount = await redis.get(cacheKey);

    if (cachedCount !== null) {
      currentUsage = parseInt(cachedCount, 10) || 0;
    } else {
      // Fetch from PostgreSQL
      const dbCounter = await prisma.usageCounter.findUnique({
        where: {
          ownerType_ownerId_metricKey_periodKey: {
            ownerType,
            ownerId,
            metricKey,
            periodKey,
          },
        },
      });
      currentUsage = dbCounter?.count || 0;
      // Populate Redis cache with 1-hour TTL
      await redis.set(cacheKey, currentUsage.toString(), 'EX', 3600);
    }

    // Soft cap on read: Read-only headroom inspections (incrementAmount <= 0) are always permitted
    if (incrementAmount <= 0) {
      return {
        allowed: true,
        currentUsage,
        limit,
        remaining: Math.max(0, limit - currentUsage),
        warning: currentUsage >= limit ? 'QUOTA_EXCEEDED_READ_ONLY' : undefined,
      };
    }

    const projectedUsage = currentUsage + incrementAmount;
    const remaining = Math.max(0, limit - currentUsage);

    if (enforcement === 'HARD') {
      if (projectedUsage > limit) {
        return {
          allowed: false,
          currentUsage,
          limit,
          remaining: 0,
          warning: 'HARD_LIMIT_EXCEEDED',
        };
      }
      return { allowed: true, currentUsage, limit, remaining };
    }

    if (enforcement === 'GRACE') {
      // Allows +15% buffer
      const graceLimit = Math.floor(limit * 1.15);
      if (projectedUsage > graceLimit) {
        return {
          allowed: false,
          currentUsage,
          limit,
          remaining: 0,
          warning: 'GRACE_LIMIT_EXCEEDED',
        };
      }
      return {
        allowed: true,
        currentUsage,
        limit,
        remaining,
        warning: projectedUsage > limit ? 'OPERATING_IN_GRACE_BUFFER' : undefined,
      };
    }

    // SOFT limit: Always allowed, emits warning if above 80% threshold
    const warning = projectedUsage >= limit * 0.8 ? 'APPROACHING_QUOTA_CAP' : undefined;
    return { allowed: true, currentUsage, limit, remaining, warning };
  }

  /**
   * 2. Atomic Meter Ingestion
   * Atomically increments usage in Redis and upserts durable record in PostgreSQL.
   */
  async recordUsage(
    ownerType: BillingOwnerType,
    ownerId: string,
    metricKey: string,
    amount = 1,
    limitSnapshot = 0
  ): Promise<{ newCount: number }> {
    const periodKey = this.getPeriodKey();
    const cacheKey = `usage:${ownerType.toLowerCase()}:${ownerId}:${metricKey}:${periodKey}`;

    // 1. Atomic Redis Increment
    const newCount = await redis.incrby(cacheKey, amount);
    await redis.expire(cacheKey, 7 * 24 * 3600); // 7-day key TTL

    // 2. Durable PostgreSQL Upsert
    try {
      await prisma.usageCounter.upsert({
        where: {
          ownerType_ownerId_metricKey_periodKey: {
            ownerType,
            ownerId,
            metricKey,
            periodKey,
          },
        },
        create: {
          ownerType,
          ownerId,
          metricKey,
          periodKey,
          count: newCount,
          limit: limitSnapshot,
        },
        update: {
          count: newCount,
          ...(limitSnapshot > 0 ? { limit: limitSnapshot } : {}),
        },
      });
    } catch (err: any) {
      console.warn('⚠️ Non-blocking DB usage counter upsert error:', err?.message || err);
    }

    return { newCount };
  }

  /**
   * 3. Fetch Summary of All Active Quotas for a Workspace
   */
  async getWorkspaceUsageSummary(ownerType: BillingOwnerType, ownerId: string, quotas: Record<string, number>) {
    const periodKey = this.getPeriodKey();
    const summary: Record<string, { count: number; limit: number; percentageUsed: number }> = {};

    for (const [metricKey, limit] of Object.entries(quotas)) {
      const cacheKey = `usage:${ownerType.toLowerCase()}:${ownerId}:${metricKey}:${periodKey}`;
      let count = 0;
      const cached = await redis.get(cacheKey);

      if (cached !== null) {
        count = parseInt(cached, 10) || 0;
      } else {
        const row = await prisma.usageCounter.findUnique({
          where: {
            ownerType_ownerId_metricKey_periodKey: {
              ownerType,
              ownerId,
              metricKey,
              periodKey,
            },
          },
        });
        count = row?.count || 0;
      }

      const percentageUsed = limit > 0 ? Number(((count / limit) * 100).toFixed(1)) : 0;
      summary[metricKey] = { count, limit, percentageUsed };
    }

    return {
      ownerType,
      ownerId,
      periodKey,
      usage: summary,
    };
  }
}

export const usageService = new UsageService();
