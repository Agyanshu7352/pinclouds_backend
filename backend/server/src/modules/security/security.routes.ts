import { Router } from 'express';
import { securityController } from './security.controller';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountType } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  mfaVerifySchema,
  createPrivacyRequestSchema,
  resolveIncidentSchema,
} from './security.schema';

const router = Router();

// ---------------------------------------------------------------------------
// 1. Multi-Factor Authentication (MFA) Endpoints
// ---------------------------------------------------------------------------

router.post('/mfa/setup', authenticate, (req, res, next) => securityController.setupMfa(req, res, next));

router.post(
  '/mfa/verify',
  authenticate,
  validateRequest({ body: mfaVerifySchema }),
  (req, res, next) => securityController.verifyMfa(req, res, next)
);

router.post('/mfa/disable', authenticate, (req, res, next) => securityController.disableMfa(req, res, next));

// ---------------------------------------------------------------------------
// 2. Privacy & DSAR Governance Endpoints
// ---------------------------------------------------------------------------

router.post(
  '/privacy/requests',
  authenticate,
  validateRequest({ body: createPrivacyRequestSchema }),
  (req, res, next) => securityController.createPrivacyRequest(req, res, next)
);

router.get('/privacy/requests', authenticate, (req, res, next) => securityController.listPrivacyRequests(req, res, next));

router.get('/privacy/export/:targetId', authenticate, (req, res, next) => securityController.exportData(req, res, next));

// ---------------------------------------------------------------------------
// 3. Platform Admin Security Incident Monitoring
// ---------------------------------------------------------------------------

router.get(
  '/incidents',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  (req, res, next) => securityController.listSecurityIncidents(req, res, next)
);

router.patch(
  '/incidents/:id/resolve',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ body: resolveIncidentSchema }),
  (req, res, next) => securityController.resolveIncident(req, res, next)
);

export default router;
