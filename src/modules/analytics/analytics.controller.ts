import { Request, Response, NextFunction } from 'express';
import { analyticsService } from './analytics.service';
import { searchAnalyticsService } from './search-analytics.service';
import { rollupService } from './rollup.service';
import { reportExportService } from './report-export.service';
import { METRIC_REGISTRY, TimeframeOption } from './analytics.schema';
import { AppError } from '../../middleware/errorHandler';

export const analyticsController = {
  /**
   * 1. Telemetry Ingestion (POST /api/analytics/track)
   */
  async track(req: Request, res: Response, next: NextFunction) {
    try {
      const { eventType, targetId, queryId, sessionToken, metadata, timestamp } = req.body;
      const actorUserId = req.auth?.userId || null;
      const organizationId = req.auth?.organizationId || null;

      const result = await analyticsService.trackAnalyticsEvent({
        eventType,
        actorUserId,
        organizationId,
        targetId,
        queryId,
        sessionToken,
        metadata,
        timestamp,
      });

      res.status(202).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * 2. Recruiter Personal Analytics (GET /api/analytics/me)
   */
  async getMe(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.auth!.userId;
      const orgId = req.auth?.organizationId || null;
      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';

      const data = await analyticsService.getRecruiterAnalytics(userId, orgId, timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 3. Organization Overview Analytics (GET /api/analytics/organization)
   */
  async getOrganization(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.auth?.organizationId;
      if (!orgId) {
        throw new AppError(403, 'Forbidden: You must belong to an organization to view organization analytics');
      }

      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const data = await analyticsService.getOrganizationAnalytics(orgId, timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 4. Organization Recruiters Activity (GET /api/analytics/organization/recruiters)
   */
  async getOrgRecruiters(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.auth?.organizationId;
      if (!orgId) {
        throw new AppError(403, 'Forbidden: You must belong to an organization');
      }

      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const limit = Number(req.query.limit) || 50;

      const data = await analyticsService.getOrgRecruitersMetrics(orgId, timeframe, limit);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 5. Organization Hybrid Recruitment Funnel (GET /api/analytics/organization/funnel)
   */
  async getOrgFunnel(req: Request, res: Response, next: NextFunction) {
    try {
      const orgId = req.auth?.organizationId;
      if (!orgId) {
        throw new AppError(403, 'Forbidden: You must belong to an organization');
      }

      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const data = await analyticsService.getOrgFunnelAnalytics(orgId, timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 6. Search Queries & Zero-Result Gaps (GET /api/analytics/search/queries)
   */
  async getSearchQueries(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = Number(req.query.limit) || 25;
      const zeroResultsOnly = String(req.query.zeroResultsOnly) === 'true';
      const isPlatformAdmin = req.auth?.accountType === 'PLATFORM_ADMIN';
      const orgId = isPlatformAdmin ? null : req.auth?.organizationId || null;

      const data = await searchAnalyticsService.getSearchQueries({ orgId, userId: req.auth!.userId, platform: isPlatformAdmin }, limit, zeroResultsOnly);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 7. Search Quality KPIs: ZRR, CTR, MRR (GET /api/analytics/search/quality)
   */
  async getSearchQuality(req: Request, res: Response, next: NextFunction) {
    try {
      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const isPlatformAdmin = req.auth?.accountType === 'PLATFORM_ADMIN';
      const orgId = isPlatformAdmin ? null : req.auth?.organizationId || null;

      const data = await searchAnalyticsService.getSearchQuality({ orgId, userId: req.auth!.userId, platform: isPlatformAdmin }, timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 8. Platform Admin Macro Overview (GET /api/analytics/platform/overview)
   */
  async getPlatformOverview(req: Request, res: Response, next: NextFunction) {
    try {
      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const data = await analyticsService.getPlatformOverview(timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 9. Platform Admin Growth Velocity (GET /api/analytics/platform/growth)
   */
  async getPlatformGrowth(req: Request, res: Response, next: NextFunction) {
    try {
      const timeframe = (req.query.timeframe as TimeframeOption) || '30d';
      const data = await analyticsService.getPlatformGrowth(timeframe);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 10. Platform Admin CV Processing Health (GET /api/analytics/platform/processing-health)
   */
  async getPlatformProcessingHealth(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await analyticsService.getPlatformProcessingHealth();
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 11. Trigger Daily Rollup (POST /api/analytics/rollup/trigger)
   */
  async triggerRollup(req: Request, res: Response, next: NextFunction) {
    try {
      const targetDate = req.body?.targetDate ? new Date(req.body.targetDate) : undefined;
      const result = await rollupService.runDailyRollup(targetDate);
      res.json({ success: true, message: 'Rollup execution completed', ...result });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 12. Create Async Report Export (POST /api/analytics/reports/export)
   */
  async createReportExport(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.auth!.userId;
      const orgId = req.auth?.organizationId || null;
      const { exportType, timeframe, format } = req.body;

      // Platform growth export requires PLATFORM_ADMIN
      if (['PLATFORM_GROWTH', 'SEARCH_QUALITY'].includes(exportType) && req.auth?.accountType !== 'PLATFORM_ADMIN') {
        throw new AppError(403, 'Platform-wide exports require a platform administrator');
      }

      if (orgId && req.auth!.accountType !== 'PLATFORM_ADMIN' && req.auth!.membershipRole !== 'ORG_ADMIN') throw new AppError(403, 'Organization administrator required for team exports');
      const result = await reportExportService.createExportJob(userId, orgId, exportType, timeframe, format);
      res.status(202).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 13. Get Report Export Job Status (GET /api/analytics/reports/export/:jobId)
   */
  async getReportExport(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.auth!.userId;
      const orgId = req.auth?.organizationId || null;
      const isPlatformAdmin = req.auth?.accountType === 'PLATFORM_ADMIN';
      const { jobId } = req.params;

      const data = await reportExportService.getExportJob(jobId, userId, orgId, isPlatformAdmin);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  /**
   * 14. Formal Metric Registry (GET /api/analytics/metrics/registry)
   */
  async getMetricRegistry(_req: Request, res: Response) {
    res.json({ success: true, registry: METRIC_REGISTRY });
  },
};
