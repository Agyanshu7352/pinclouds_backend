import { prisma } from '../../config/database';
import { BillingOwnerType, SubscriptionStatus, BillingInterval } from '@prisma/client';
import { DEFAULT_FREE_POLICY, EntitlementKey, QuotaKey, createPlanSchema, createEntitlementOverrideSchema } from './billing.schema';
import { entitlementService } from './entitlement.service';
import { AppError } from '../../middleware/errorHandler';
import { z } from 'zod';

export class SubscriptionService {
  /**
   * Helper to format Plan / PlanVersion objects, safely converting BigInt to Number.
   */
  private formatPlanVersion(pv: any) {
    if (!pv) return pv;
    return {
      ...pv,
      amountInMinorUnits: pv.amountInMinorUnits !== undefined ? Number(pv.amountInMinorUnits) : 0,
    };
  }

  private formatPlan(plan: any) {
    if (!plan) return plan;
    return {
      ...plan,
      versions: plan.versions ? plan.versions.map((v: any) => this.formatPlanVersion(v)) : undefined,
    };
  }

  /**
   * 1. Seed or Ensure Standard Default Plans (Deliverable C & D)
   */
  async ensureDefaultPlans(): Promise<void> {
    const plansToSeed = [
      {
        code: 'FREE',
        name: 'Starter / Free MVP',
        description: 'Complete recruitment discoverability and workflows with anti-abuse limits.',
        currency: 'INR',
        amountInMinorUnits: BigInt(0),
        billingInterval: BillingInterval.MONTHLY,
        features: DEFAULT_FREE_POLICY.features,
        quotas: DEFAULT_FREE_POLICY.quotas,
      },
      {
        code: 'PRO',
        name: 'Professional Recruiter',
        description: 'Enhanced throughput for active independent recruiters.',
        currency: 'INR',
        amountInMinorUnits: BigInt(499900), // ₹4,999/mo
        billingInterval: BillingInterval.MONTHLY,
        features: {
          ...DEFAULT_FREE_POLICY.features,
          [EntitlementKey.CANDIDATE_SEARCH_AI_SEMANTIC]: true,
          [EntitlementKey.ANALYTICS_ADVANCED_REPORTING]: true,
        },
        quotas: {
          [QuotaKey.CV_DOWNLOADS]: 1000,
          [QuotaKey.CV_REQUESTS]: 2000,
          [QuotaKey.SAVED_CANDIDATES]: 5000,
          [QuotaKey.RECRUITER_SEATS]: 1,
          [QuotaKey.BULK_IMPORTS]: 20,
        },
      },
      {
        code: 'BUSINESS',
        name: 'Business Team',
        description: 'Multi-seat recruiting teams with collaboration and higher capacity.',
        currency: 'INR',
        amountInMinorUnits: BigInt(1499900), // ₹14,999/mo
        billingInterval: BillingInterval.MONTHLY,
        features: {
          ...DEFAULT_FREE_POLICY.features,
          [EntitlementKey.API_PUBLIC_ACCESS]: true,
        },
        quotas: {
          [QuotaKey.CV_DOWNLOADS]: 5000,
          [QuotaKey.CV_REQUESTS]: 10000,
          [QuotaKey.SAVED_CANDIDATES]: 25000,
          [QuotaKey.RECRUITER_SEATS]: 10,
          [QuotaKey.BULK_IMPORTS]: 100,
        },
      },
      {
        code: 'ENTERPRISE',
        name: 'Enterprise Scale',
        description: 'High-volume recruiting agencies and enterprise HR teams.',
        currency: 'INR',
        amountInMinorUnits: BigInt(4999900), // ₹49,999/mo
        billingInterval: BillingInterval.MONTHLY,
        features: {
          ...DEFAULT_FREE_POLICY.features,
          [EntitlementKey.API_PUBLIC_ACCESS]: true,
        },
        quotas: {
          [QuotaKey.CV_DOWNLOADS]: 25000,
          [QuotaKey.CV_REQUESTS]: 50000,
          [QuotaKey.SAVED_CANDIDATES]: 100000,
          [QuotaKey.RECRUITER_SEATS]: 50,
          [QuotaKey.BULK_IMPORTS]: 500,
        },
      },
    ];

    for (const p of plansToSeed) {
      const existing = await prisma.plan.findUnique({
        where: { code: p.code },
        include: { versions: true },
      });

      if (!existing) {
        await prisma.plan.create({
          data: {
            code: p.code,
            name: p.name,
            description: p.description,
            versions: {
              create: {
                versionNumber: 1,
                currency: p.currency,
                amountInMinorUnits: p.amountInMinorUnits,
                billingInterval: p.billingInterval,
                features: p.features,
                quotas: p.quotas,
                isActive: true,
              },
            },
          },
        });
      }
    }
  }

  /**
   * 2. Plan Catalog Management
   */
  async createPlan(data: z.infer<typeof createPlanSchema>) {
    const existing = await prisma.plan.findUnique({ where: { code: data.code } });
    if (existing) {
      throw new AppError(409, `Plan with code '${data.code}' already exists.`, 'PLAN_ALREADY_EXISTS');
    }

    const plan = await prisma.plan.create({
      data: {
        code: data.code,
        name: data.name,
        description: data.description,
        isPublic: data.isPublic,
        versions: {
          create: {
            versionNumber: 1,
            currency: data.currency,
            amountInMinorUnits: BigInt(data.amountInMinorUnits),
            billingInterval: data.billingInterval,
            features: data.features,
            quotas: data.quotas,
            isActive: true,
          },
        },
      },
      include: { versions: true },
    });

    return this.formatPlan(plan);
  }

  async listPlans(includeInactive = false) {
    const plans = await prisma.plan.findMany({
      where: includeInactive ? {} : { isActive: true, isPublic: true },
      include: {
        versions: {
          where: includeInactive ? {} : { isActive: true },
          orderBy: { versionNumber: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return plans.map((p) => this.formatPlan(p));
  }

  async getPlanByCode(code: string) {
    const plan = await prisma.plan.findUnique({
      where: { code },
      include: {
        versions: {
          where: { isActive: true },
          orderBy: { versionNumber: 'desc' },
          take: 1,
        },
      },
    });

    if (!plan) {
      throw new AppError(404, `Plan '${code}' not found.`, 'PLAN_NOT_FOUND');
    }

    return this.formatPlan(plan);
  }

  /**
   * 3. Workspace Subscription Creation & Assignment (Deliverable E & F)
   */
  async createSubscription(input: {
    ownerType: BillingOwnerType;
    ownerId: string;
    planCode: string;
    paymentProvider?: string;
    externalCustomerId?: string;
    externalSubId?: string;
    metadata?: Record<string, any>;
  }) {
    const plan = await this.getPlanByCode(input.planCode);
    const latestVersion = plan.versions?.[0];
    if (!latestVersion) {
      throw new AppError(400, `No active version available for plan '${input.planCode}'.`, 'PLAN_VERSION_MISSING');
    }

    // Check if there is an existing active subscription
    const existingActive = await prisma.subscription.findFirst({
      where: {
        ownerType: input.ownerType,
        ...(input.ownerType === BillingOwnerType.ORGANIZATION
          ? { organizationId: input.ownerId }
          : { userId: input.ownerId }),
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] },
      },
    });

    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days period

    let subscription: any;

    if (existingActive) {
      // Upgrade / change existing subscription
      subscription = await prisma.subscription.update({
        where: { id: existingActive.id },
        data: {
          planVersionId: latestVersion.id,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          paymentProvider: input.paymentProvider || existingActive.paymentProvider,
          externalCustomerId: input.externalCustomerId || existingActive.externalCustomerId,
          externalSubId: input.externalSubId || existingActive.externalSubId,
          metadata: (input.metadata || existingActive.metadata || {}) as any,
        },
        include: {
          planVersion: {
            include: { plan: true },
          },
        },
      });
    } else {
      // New subscription
      subscription = await prisma.subscription.create({
        data: {
          ownerType: input.ownerType,
          userId: input.ownerType === BillingOwnerType.USER ? input.ownerId : null,
          organizationId: input.ownerType === BillingOwnerType.ORGANIZATION ? input.ownerId : null,
          planVersionId: latestVersion.id,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          paymentProvider: input.paymentProvider || 'MOCK_STRIPE',
          externalCustomerId: input.externalCustomerId,
          externalSubId: input.externalSubId,
          metadata: (input.metadata || {}) as any,
        },
        include: {
          planVersion: {
            include: { plan: true },
          },
        },
      });
    }

    // Invalidate Redis entitlement cache
    await entitlementService.invalidateEntitlementCache(input.ownerType, input.ownerId);

    return {
      ...subscription,
      planVersion: this.formatPlanVersion(subscription.planVersion),
    };
  }

  /**
   * 4. Retrieve Active Subscription
   */
  async getActiveSubscription(ownerType: BillingOwnerType, ownerId: string) {
    const sub = await prisma.subscription.findFirst({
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

    if (!sub) return null;

    return {
      ...sub,
      planVersion: this.formatPlanVersion(sub.planVersion),
    };
  }

  /**
   * 5. Cancel Subscription (Deliverable F - Graceful End of Period)
   */
  async cancelSubscription(
    ownerType: BillingOwnerType,
    ownerId: string,
    cancelAtPeriodEnd = true
  ) {
    const sub = await this.getActiveSubscription(ownerType, ownerId);
    if (!sub) {
      throw new AppError(404, 'No active subscription found to cancel.', 'SUBSCRIPTION_NOT_FOUND');
    }

    const updated = await prisma.subscription.update({
      where: { id: sub.id },
      data: {
        cancelAtPeriodEnd,
        cancelledAt: new Date(),
        status: cancelAtPeriodEnd ? sub.status : SubscriptionStatus.CANCELLED,
      },
      include: {
        planVersion: {
          include: { plan: true },
        },
      },
    });

    await entitlementService.invalidateEntitlementCache(ownerType, ownerId);

    return {
      ...updated,
      planVersion: this.formatPlanVersion(updated.planVersion),
    };
  }

  /**
   * 6. Transition Subscription Status (Webhook or Lifecycle trigger)
   */
  async transitionStatus(
    subscriptionId: string,
    newStatus: SubscriptionStatus,
    metadataUpdates?: Record<string, any>
  ) {
    const sub = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });

    if (!sub) {
      throw new AppError(404, 'Subscription not found.', 'SUBSCRIPTION_NOT_FOUND');
    }

    const updated = await prisma.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: newStatus,
        ...(metadataUpdates ? { metadata: { ...(sub.metadata as object), ...metadataUpdates } } : {}),
      },
      include: {
        planVersion: {
          include: { plan: true },
        },
      },
    });

    const ownerId = sub.ownerType === BillingOwnerType.ORGANIZATION ? sub.organizationId! : sub.userId!;
    await entitlementService.invalidateEntitlementCache(sub.ownerType, ownerId);

    return {
      ...updated,
      planVersion: this.formatPlanVersion(updated.planVersion),
    };
  }

  /**
   * 7. 7-Day Past-Due Grace Period Evaluator (Deliverable F & Failure Scenario 3)
   */
  async evaluatePastDueGracePeriod(subscriptionId: string): Promise<{
    inGracePeriod: boolean;
    daysRemaining: number;
    status: SubscriptionStatus;
  }> {
    const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!sub) {
      throw new AppError(404, 'Subscription not found.', 'SUBSCRIPTION_NOT_FOUND');
    }

    if (sub.status !== SubscriptionStatus.PAST_DUE) {
      return {
        inGracePeriod: false,
        daysRemaining: 0,
        status: sub.status,
      };
    }

    const now = new Date();
    const gracePeriodEnd = new Date(sub.currentPeriodEnd.getTime() + 7 * 24 * 60 * 60 * 1000); // +7 days

    if (now > gracePeriodEnd) {
      // Grace period expired! Transition to EXPIRED
      const updated = await this.transitionStatus(subscriptionId, SubscriptionStatus.EXPIRED, {
        expiredReason: 'PAST_DUE_GRACE_PERIOD_EXCEEDED',
      });
      return {
        inGracePeriod: false,
        daysRemaining: 0,
        status: updated.status,
      };
    }

    const msRemaining = gracePeriodEnd.getTime() - now.getTime();
    const daysRemaining = Math.max(1, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));

    return {
      inGracePeriod: true,
      daysRemaining,
      status: SubscriptionStatus.PAST_DUE,
    };
  }

  /**
   * 8. Seat Quota Enforcement for Organizations (Deliverable J & Scenario 6)
   */
  async checkSeatQuota(organizationId: string): Promise<{
    allowed: boolean;
    currentSeats: number;
    seatLimit: number;
  }> {
    const entitlements = await entitlementService.resolveEntitlements({
      userId: 'system',
      accountType: 'ORGANIZATION',
      organizationId,
      userStatus: 'ACTIVE',
      membershipId: null,
      membershipRole: null,
      permissions: [],
    });

    const seatLimit = entitlements.quotas[QuotaKey.RECRUITER_SEATS] || 50;

    const currentSeats = await prisma.organizationMembership.count({
      where: {
        organizationId,
        status: { in: ['ACTIVE', 'INVITED'] },
      },
    });

    const allowed = currentSeats < seatLimit;

    if (!allowed && entitlementService.getBillingMode() === 'ENFORCED') {
      throw new AppError(
        402,
        `Seat limit of ${seatLimit} reached. Upgrade plan to invite additional team members.`,
        'SEAT_QUOTA_EXCEEDED'
      );
    }

    return {
      allowed,
      currentSeats,
      seatLimit,
    };
  }

  /**
   * 9. Administrative Entitlement Overrides (Deliverable N)
   */
  async createEntitlementOverride(
    adminUserId: string,
    data: z.infer<typeof createEntitlementOverrideSchema>
  ) {
    const override = await prisma.entitlementOverride.create({
      data: {
        ownerType: data.ownerType,
        ownerId: data.ownerId,
        featureKey: data.featureKey,
        overrideType: data.overrideType,
        booleanValue: data.booleanValue ?? null,
        quotaBonus: data.quotaBonus ?? null,
        validUntil: new Date(data.validUntil),
        reason: data.reason,
        grantedById: adminUserId,
      },
      include: {
        grantedBy: {
          select: { id: true, email: true, displayName: true },
        },
      },
    });

    // Invalidate Redis cache so override takes effect immediately
    await entitlementService.invalidateEntitlementCache(data.ownerType, data.ownerId);

    return override;
  }

  async listEntitlementOverrides(ownerType?: BillingOwnerType, ownerId?: string) {
    return prisma.entitlementOverride.findMany({
      where: {
        ...(ownerType ? { ownerType } : {}),
        ...(ownerId ? { ownerId } : {}),
      },
      include: {
        grantedBy: {
          select: { id: true, email: true, displayName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const subscriptionService = new SubscriptionService();
