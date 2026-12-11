import { Request, Response, NextFunction } from 'express';
import { entitlementService } from './entitlement.service';
import { subscriptionService } from './subscription.service';
import { usageService } from './usage.service';
import { webhookProcessorService } from './provider.service';
import { createAuditLog } from '../../utils/audit';
import { AppError } from '../../middleware/errorHandler';
import { BillingOwnerType } from '@prisma/client';

export class BillingController {
  /**
   * 1. GET /api/billing/me
   * Complete Workspace Billing & Entitlement Overview
   */
  async getWorkspaceBilling(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { ownerType, ownerId } = entitlementService.resolveOwnerContext(auth);

      const entitlements = await entitlementService.resolveEntitlements(auth);
      const subscription = await subscriptionService.getActiveSubscription(ownerType, ownerId);
      const usage = await usageService.getWorkspaceUsageSummary(ownerType, ownerId, entitlements.quotas);

      res.status(200).json({
        billingMode: entitlementService.getBillingMode(),
        ownerType,
        ownerId,
        subscription,
        entitlements,
        usage,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 2. GET /api/billing/plans
   * Public Plan Catalog
   */
  async listPlans(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const plans = await subscriptionService.listPlans(false);
      res.status(200).json({ plans });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 3. GET /api/billing/usage
   * Detailed Current Period Metered Usage
   */
  async getUsage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { ownerType, ownerId } = entitlementService.resolveOwnerContext(auth);
      const entitlements = await entitlementService.resolveEntitlements(auth);
      const summary = await usageService.getWorkspaceUsageSummary(ownerType, ownerId, entitlements.quotas);

      res.status(200).json(summary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * 4. POST /api/billing/subscribe
   * Subscribe / Upgrade Workspace Plan
   */
  async createSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { ownerType, ownerId } = entitlementService.resolveOwnerContext(auth);

      if (auth.organizationId && auth.membershipRole !== 'ORG_ADMIN' && auth.accountType !== 'PLATFORM_ADMIN') {
        throw new AppError(403, 'Organization administrator required');
      }
      if (process.env.NODE_ENV === 'production') {
        const plan = await subscriptionService.getPlanByCode(req.body.planCode);
        if (plan.versions[0]?.amountInMinorUnits !== BigInt(0)) {
          throw new AppError(403, 'Paid plans require confirmed provider payment');
        }
      }
      // Tampering Protection (Deliverable J & Scenario 10):
      // A caller cannot subscribe on behalf of a different owner
      if (req.body.ownerType !== ownerType) {
        throw new AppError(403, 'Forbidden: Owner type mismatch with session', 'OWNER_MISMATCH');
      }

      if (ownerType === BillingOwnerType.ORGANIZATION && req.body.organizationId && req.body.organizationId !== ownerId) {
        throw new AppError(403, 'Forbidden: Cannot subscribe on behalf of another organization', 'ORG_MISMATCH');
      }

      const subscription = await subscriptionService.createSubscription({
        ownerType,
        ownerId,
        planCode: req.body.planCode,
        paymentProvider: req.body.paymentProvider,
      });

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'SUBSCRIPTION_CREATED',
        resourceType: 'SUBSCRIPTION',
        resourceId: subscription.id,
        organizationId: auth.organizationId,
        metadata: {
          planCode: req.body.planCode,
          ownerType,
          ownerId,
        },
      });

      res.status(201).json({
        message: 'Subscription successfully activated',
        subscription,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 5. POST /api/billing/subscription/cancel
   * Cancel Subscription
   */
  async cancelSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const { ownerType, ownerId } = entitlementService.resolveOwnerContext(auth);
      if (auth.organizationId && auth.membershipRole !== 'ORG_ADMIN' && auth.accountType !== 'PLATFORM_ADMIN') throw new AppError(403, 'Organization administrator required');
      const cancelAtPeriodEnd = req.body.cancelAtPeriodEnd !== false;

      const subscription = await subscriptionService.cancelSubscription(ownerType, ownerId, cancelAtPeriodEnd);

      await createAuditLog({
        actorId: auth.userId,
        actorType: auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'SUBSCRIPTION_CANCELLED',
        resourceType: 'SUBSCRIPTION',
        resourceId: subscription.id,
        organizationId: auth.organizationId,
        metadata: {
          cancelAtPeriodEnd,
          ownerType,
          ownerId,
        },
      });

      res.status(200).json({
        message: cancelAtPeriodEnd
          ? 'Subscription set to cancel at end of current billing period'
          : 'Subscription immediately cancelled',
        subscription,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 6. POST /api/billing/admin/overrides
   * Platform Admin Entitlement Override Grant
   */
  async createEntitlementOverride(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const auth = req.auth!;
      const override = await subscriptionService.createEntitlementOverride(auth.userId, req.body);

      await createAuditLog({
        actorId: auth.userId,
        actorType: 'PLATFORM_ADMIN',
        action: 'ENTITLEMENT_OVERRIDE_GRANTED',
        resourceType: 'ENTITLEMENT_OVERRIDE',
        resourceId: override.id,
        metadata: {
          ownerType: req.body.ownerType,
          ownerId: req.body.ownerId,
          featureKey: req.body.featureKey,
          reason: req.body.reason,
        },
      });

      res.status(201).json({
        message: 'Entitlement override successfully granted',
        override,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 7. GET /api/billing/admin/overrides
   * List Administrative Entitlement Overrides
   */
  async listEntitlementOverrides(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { ownerType, ownerId } = req.query;
      const overrides = await subscriptionService.listEntitlementOverrides(
        ownerType as BillingOwnerType | undefined,
        ownerId as string | undefined
      );

      res.status(200).json({ overrides });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 8. POST /api/billing/webhooks/:provider
   * Payment Gateway Inbound Webhook Receiver
   */
  async handleWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const provider = req.params.provider;
      const signature =
        (req.headers['x-signature'] as string) ||
        (req.headers['stripe-signature'] as string) ||
        (req.headers['x-razorpay-signature'] as string) ||
        '';

      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      if (!rawBody) throw new AppError(400, 'Expected JSON webhook body');

      const result = await webhookProcessorService.processWebhook(
        provider,
        rawBody,
        signature,
        req.body
      );

      res.status(200).json({
        received: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const billingController = new BillingController();
