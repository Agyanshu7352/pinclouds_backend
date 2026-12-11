import { Router } from 'express';
import { billingController } from './billing.controller';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountType } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  createSubscriptionSchema,
  cancelSubscriptionSchema,
  createEntitlementOverrideSchema,
  webhookParamsSchema,
} from './billing.schema';

const router = Router();

// ---------------------------------------------------------------------------
// Public & Workspace Endpoints
// ---------------------------------------------------------------------------

// Public plan catalog
router.get('/plans', (req, res, next) => billingController.listPlans(req, res, next));

// Workspace billing overview (entitlements, active sub, usage)
router.get('/me', authenticate, (req, res, next) => billingController.getWorkspaceBilling(req, res, next));

// Workspace metered usage metrics
router.get('/usage', authenticate, (req, res, next) => billingController.getUsage(req, res, next));

// Subscribe / upgrade plan
router.post(
  '/subscribe',
  authenticate,
  validateRequest({ body: createSubscriptionSchema }),
  (req, res, next) => billingController.createSubscription(req, res, next)
);

// Cancel active subscription
router.post(
  '/subscription/cancel',
  authenticate,
  validateRequest({ body: cancelSubscriptionSchema }),
  (req, res, next) => billingController.cancelSubscription(req, res, next)
);

// ---------------------------------------------------------------------------
// Platform Admin Control Plane Endpoints
// ---------------------------------------------------------------------------

// List entitlement overrides
router.get(
  '/admin/overrides',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  (req, res, next) => billingController.listEntitlementOverrides(req, res, next)
);

// Grant entitlement override
router.post(
  '/admin/overrides',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ body: createEntitlementOverrideSchema }),
  (req, res, next) => billingController.createEntitlementOverride(req, res, next)
);

// ---------------------------------------------------------------------------
// Payment Provider Webhook Endpoint
// ---------------------------------------------------------------------------

router.post(
  '/webhooks/:provider',
  validateRequest({ params: webhookParamsSchema }),
  (req, res, next) => billingController.handleWebhook(req, res, next)
);

export default router;
