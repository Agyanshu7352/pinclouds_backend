import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { BillingOwnerType, SubscriptionStatus } from '@prisma/client';
import { DEFAULT_FREE_POLICY, EntitlementKey, QuotaKey } from './billing.schema';
import { usageService, EnforcementType } from './usage.service';
import { AppError } from '../../middleware/errorHandler';
import type { AuthContext } from '../../types';

export type BillingMode = 'DISABLED' | 'SHADOW' | 'ENFORCED';

export class EntitlementService {
  private billingMode: BillingMode = (process.env.BILLING_MODE as BillingMode) || 'DISABLED';

  /**
   * Configure billing operating mode dynamically (useful for test suites & transitions)
   */
  setBillingMode(mode: BillingMode) {
    this.billingMode = mode;
  }

  getBillingMode(): BillingMode {
    return this.billingMode;
  }

  /**
   * Derive billing owner context from authenticated request
   */
  resolveOwnerContext(auth: AuthContext): { ownerType: BillingOwnerType; ownerId: string } {
    if (auth.accountType === 'ORGANIZATION' && auth.organizationId) {
      return { ownerType: BillingOwnerType.ORGANIZATION, ownerId: auth.organizationId };
    }
    return { ownerType: BillingOwnerType.USER, ownerId: auth.userId };
  }

  /**
   * 1. Resolve Complete Entitlements & Quotas for Workspace (Deliverable B & M)
   * Memoized / Cached in Redis with 5-minute TTL.
   */
  async resolveEntitlements(auth: AuthContext): Promise<{
    features: Record<string, boolean>;
    quotas: Record<string, number>;
    planCode: string;
    subscriptionStatus: string;
  }> {
    // 1. Platform Admin always has full bypass
    if (auth.accountType === 'PLATFORM_ADMIN') {
      return {
        features: Object.values(EntitlementKey).reduce((acc, k) => ({ ...acc, [k]: true }), {}),
        quotas: Object.values(QuotaKey).reduce((acc, k) => ({ ...acc, [k]: 999999 }), {}),
        planCode: 'PLATFORM_ADMIN',
        subscriptionStatus: 'ACTIVE',
      };
    }

    const { ownerType, ownerId } = this.resolveOwnerContext(auth);
    const cacheKey = `entitlements:${ownerType.toLowerCase()}:${ownerId}`;

    // Redis cache lookup
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {}
    }

    // 2. Free MVP Mode (BILLING_MODE = 'DISABLED')
    if (this.billingMode === 'DISABLED') {
      const result = {
        features: { ...DEFAULT_FREE_POLICY.features },
        quotas: { ...DEFAULT_FREE_POLICY.quotas },
        planCode: 'FREE_DEFAULT',
        subscriptionStatus: 'ACTIVE',
      };
      await redis.set(cacheKey, JSON.stringify(result), 'EX', 300);
      return result;
    }

    // 3. ENFORCED or SHADOW Mode: Evaluate real DB subscription
    let baseFeatures: Record<string, boolean> = { ...DEFAULT_FREE_POLICY.features };
    let baseQuotas: Record<string, number> = { ...DEFAULT_FREE_POLICY.quotas };
    let planCode = 'FREE';
    let subStatus = 'NONE';

    // Find active or past-due (grace period) subscription
    const activeSub = await prisma.subscription.findFirst({
      where: {
        ownerType,
        ...(ownerType === BillingOwnerType.ORGANIZATION
          ? { organizationId: ownerId }
          : { userId: ownerId }),
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] },
      },
      include: {
        planVersion: {
          include: { plan: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (activeSub) {
      planCode = activeSub.planVersion.plan.code;
      subStatus = activeSub.status;
      const planFeatures = (activeSub.planVersion.features as Record<string, boolean>) || {};
      const planQuotas = (activeSub.planVersion.quotas as Record<string, number>) || {};

      baseFeatures = { ...baseFeatures, ...planFeatures };
      baseQuotas = { ...baseQuotas, ...planQuotas };
    }

    // 4. Apply Active Entitlement Overrides (Deliverable N)
    const activeOverrides = await prisma.entitlementOverride.findMany({
      where: {
        ownerType,
        ownerId,
        validUntil: { gte: new Date() },
      },
    });

    for (const ov of activeOverrides) {
      if (ov.overrideType === 'BOOLEAN' && typeof ov.booleanValue === 'boolean') {
        baseFeatures[ov.featureKey] = ov.booleanValue;
      } else if (ov.overrideType === 'QUOTA_BONUS' && ov.quotaBonus) {
        baseQuotas[ov.featureKey] = (baseQuotas[ov.featureKey] || 0) + ov.quotaBonus;
      }
    }

    const resolved = {
      features: baseFeatures,
      quotas: baseQuotas,
      planCode,
      subscriptionStatus: subStatus,
    };

    // Cache in Redis for 5 minutes
    await redis.set(cacheKey, JSON.stringify(resolved), 'EX', 300);

    return resolved;
  }

  /**
   * 2. Boolean Feature Access Gate
   */
  async checkAccess(auth: AuthContext, featureKey: EntitlementKey | string): Promise<boolean> {
    const entitlements = await this.resolveEntitlements(auth);
    const isAllowed = !!entitlements.features[featureKey];

    if (!isAllowed) {
      if (this.billingMode === 'SHADOW') {
        console.warn(`[ShadowBilling] Access denied for feature '${featureKey}' to ${auth.userId}`);
        return true; // Don't block user in shadow mode
      }
      throw new AppError(
        402,
        `Payment Required: Your current plan does not include '${featureKey}' capability.`,
        'PLAN_UPGRADE_REQUIRED'
      );
    }

    return true;
  }

  /**
   * 3. Metered Quota Access Gate
   */
  async checkQuotaAccess(
    auth: AuthContext,
    quotaKey: QuotaKey | string,
    incrementAmount = 1,
    enforcement: EnforcementType = 'HARD'
  ): Promise<{ allowed: boolean; remaining: number }> {
    const entitlements = await this.resolveEntitlements(auth);
    const limit = entitlements.quotas[quotaKey] || 0;
    const { ownerType, ownerId } = this.resolveOwnerContext(auth);

    const quotaResult = await usageService.checkQuota(
      ownerType,
      ownerId,
      quotaKey,
      limit,
      incrementAmount,
      enforcement
    );

    if (!quotaResult.allowed) {
      if (this.billingMode === 'SHADOW') {
        console.warn(`[ShadowBilling] Quota exceeded for metric '${quotaKey}' by ${ownerId}`);
        return { allowed: true, remaining: 0 };
      }
      throw new AppError(
        402,
        `Payment Required: Monthly quota limit of ${limit} reached for '${quotaKey}'.`,
        'QUOTA_EXCEEDED'
      );
    }

    return { allowed: true, remaining: quotaResult.remaining };
  }

  /**
   * 4. Invalidate Redis Entitlement Cache
   */
  async invalidateEntitlementCache(ownerType: BillingOwnerType, ownerId: string): Promise<void> {
    try {
      const cacheKey = `entitlements:${ownerType.toLowerCase()}:${ownerId}`;
      await redis.del(cacheKey);
    } catch (e) {}
  }
}

export const entitlementService = new EntitlementService();
