import { Router } from 'express';
import { analyticsController } from './analytics.controller';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate';
import { requireAccountType } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  trackEventSchema,
  recruiterAnalyticsQuerySchema,
  orgAnalyticsQuerySchema,
  orgRecruitersQuerySchema,
  orgFunnelQuerySchema,
  searchQueriesQuerySchema,
  searchQualityQuerySchema,
  platformAnalyticsQuerySchema,
  triggerRollupSchema,
  createReportExportSchema,
  exportJobParamsSchema,
} from './analytics.schema';

const router = Router();

// ---------------------------------------------------------------------------
// 1. Non-Blocking Telemetry Ingestion
// ---------------------------------------------------------------------------
router.post(
  '/track',
  optionalAuthenticate,
  validateRequest({ body: trackEventSchema }),
  analyticsController.track
);

// ---------------------------------------------------------------------------
// 2. Personal Recruiter Analytics
// ---------------------------------------------------------------------------
router.get(
  '/me',
  authenticate,
  validateRequest({ query: recruiterAnalyticsQuerySchema }),
  analyticsController.getMe
);

// ---------------------------------------------------------------------------
// 3. Organization Team Analytics & Funnel (Tenant Scoped)
// ---------------------------------------------------------------------------
router.get(
  '/organization',
  authenticate,
  validateRequest({ query: orgAnalyticsQuerySchema }),
  analyticsController.getOrganization
);

router.get(
  '/organization/recruiters',
  authenticate,
  validateRequest({ query: orgRecruitersQuerySchema }),
  analyticsController.getOrgRecruiters
);

router.get(
  '/organization/funnel',
  authenticate,
  validateRequest({ query: orgFunnelQuerySchema }),
  analyticsController.getOrgFunnel
);

// ---------------------------------------------------------------------------
// 4. Search Analytics & Discovery Quality
// ---------------------------------------------------------------------------
router.get(
  '/search/queries',
  authenticate,
  validateRequest({ query: searchQueriesQuerySchema }),
  analyticsController.getSearchQueries
);

router.get(
  '/search/quality',
  authenticate,
  validateRequest({ query: searchQualityQuerySchema }),
  analyticsController.getSearchQuality
);

// ---------------------------------------------------------------------------
// 5. Platform Admin Control Plane Analytics
// ---------------------------------------------------------------------------
router.get(
  '/platform/overview',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ query: platformAnalyticsQuerySchema }),
  analyticsController.getPlatformOverview
);

router.get(
  '/platform/growth',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ query: platformAnalyticsQuerySchema }),
  analyticsController.getPlatformGrowth
);

router.get(
  '/platform/processing-health',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  analyticsController.getPlatformProcessingHealth
);

router.post(
  '/rollup/trigger',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ body: triggerRollupSchema }),
  analyticsController.triggerRollup
);

// ---------------------------------------------------------------------------
// 6. Asynchronous Report Generation & Export Engine
// ---------------------------------------------------------------------------
router.post(
  '/reports/export',
  authenticate,
  validateRequest({ body: createReportExportSchema }),
  analyticsController.createReportExport
);

router.get(
  '/reports/export/:jobId',
  authenticate,
  validateRequest({ params: exportJobParamsSchema }),
  analyticsController.getReportExport
);

// ---------------------------------------------------------------------------
// 7. Metric Definitions & Registry (Deliverable J)
// ---------------------------------------------------------------------------
router.get('/metrics/registry', authenticate, analyticsController.getMetricRegistry);

export default router;

