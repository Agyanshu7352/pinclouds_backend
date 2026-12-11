import crypto from 'crypto';
import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { AnalyticsEventType, Prisma } from '@prisma/client';
import { TimeframeOption } from './analytics.schema';

export interface TrackEventParams {
  eventType: AnalyticsEventType;
  actorUserId?: string | null;
  organizationId?: string | null;
  targetId?: string | null;
  queryId?: string | null;
  sessionToken?: string | null;
  metadata?: Record<string, any>;
  timestamp?: Date | string;
}

export class AnalyticsService {
  /**
   * Helper to compute start & end dates from timeframe option
   */
  resolveDateRange(timeframe: TimeframeOption = '30d'): { startDate: Date; endDate: Date } {
    const endDate = new Date();
    const startDate = new Date();

    switch (timeframe) {
      case 'today':
        startDate.setUTCHours(0, 0, 0, 0);
        break;
      case '7d':
        startDate.setUTCDate(endDate.getUTCDate() - 7);
        startDate.setUTCHours(0, 0, 0, 0);
        break;
      case '30d':
        startDate.setUTCDate(endDate.getUTCDate() - 30);
        startDate.setUTCHours(0, 0, 0, 0);
        break;
      case '90d':
        startDate.setUTCDate(endDate.getUTCDate() - 90);
        startDate.setUTCHours(0, 0, 0, 0);
        break;
      case 'this_month':
        startDate.setUTCDate(1);
        startDate.setUTCHours(0, 0, 0, 0);
        break;
      default:
        startDate.setUTCDate(endDate.getUTCDate() - 30);
        startDate.setUTCHours(0, 0, 0, 0);
    }

    return { startDate, endDate };
  }

  /**
   * 1. Non-Blocking Ingestion with Idempotency & Deduplication
   * Ensures high-value operational flows NEVER fail if analytics logging experiences issues.
   */
  async trackAnalyticsEvent(params: TrackEventParams): Promise<{ success: boolean; eventId?: string; deduplicated?: boolean }> {
    try {
      const eventTime = params.timestamp ? new Date(params.timestamp) : new Date();

      // Deduplication for high-value workflow events (Scenario 2)
      const dedupeSensitiveEvents: AnalyticsEventType[] = [
        AnalyticsEventType.CV_DOWNLOADED,
        AnalyticsEventType.CV_REQUESTED,
        AnalyticsEventType.CANDIDATE_SAVED,
        AnalyticsEventType.CONTACT_RECORDED,
      ];

      if (dedupeSensitiveEvents.includes(params.eventType) && params.actorUserId && params.targetId) {
        // Construct window hash (rounded to 60-second window)
        const windowTimestamp = Math.floor(eventTime.getTime() / 60000);
        const hashPayload = `${params.eventType}:${params.actorUserId}:${params.targetId}:${windowTimestamp}`;
        const dedupeKey = `analytics:dedupe:${crypto.createHash('sha256').update(hashPayload).digest('hex')}`;

        const isDuplicate = await redis.get(dedupeKey);
        if (isDuplicate) {
          return { success: true, deduplicated: true };
        }

        // Set deduplication lock with 60 seconds TTL
        await redis.set(dedupeKey, '1', 'EX', 60);
      }

      // Persist raw event
      const event = await prisma.analyticsEvent.create({
        data: {
          eventType: params.eventType,
          actorUserId: params.actorUserId || null,
          organizationId: params.organizationId || null,
          targetId: params.targetId || null,
          queryId: params.queryId || null,
          sessionToken: params.sessionToken || null,
          metadata: params.metadata || {},
          timestamp: eventTime,
        },
      });

      // Invalidate relevant Redis caches asynchronously
      this.invalidateCache(params.actorUserId, params.organizationId).catch(() => {});

      return { success: true, eventId: event.id };
    } catch (error: any) {
      // Scenario 1: Non-blocking error handling. Log warning but NEVER throw to caller!
      console.warn('⚠️ Non-blocking analytics telemetry error:', error?.message || error);
      return { success: false };
    }
  }

  /**
   * Cache Invalidation Helper
   */
  async invalidateCache(userId?: string | null, orgId?: string | null): Promise<void> {
    try {
      if (userId) {
        const userKeys = await redis.keys(`analytics:recruiter:${userId}:*`);
        if (userKeys && userKeys.length > 0) {
          await redis.del(...userKeys);
        }
      }
      if (orgId) {
        const orgKeys = await redis.keys(`analytics:org:${orgId}:*`);
        if (orgKeys && orgKeys.length > 0) {
          await redis.del(...orgKeys);
        }
      }
      const platformKeys = await redis.keys('analytics:platform:*');
      if (platformKeys && platformKeys.length > 0) {
        await redis.del(...platformKeys);
      }
    } catch (err: any) {
      // Ignore cache flush errors
    }
  }

  /**
   * 2. Recruiter Personal Intelligence (/api/analytics/me)
   */
  async getRecruiterAnalytics(userId: string, orgId: string | null, timeframe: TimeframeOption = '30d') {
    const cacheKey = `analytics:recruiter:${userId}:${timeframe}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {}
    }

    const { startDate, endDate } = this.resolveDateRange(timeframe);

    // Query historical rolled-up daily metrics
    const dailyMetrics = await prisma.dailyRecruiterMetrics.findMany({
      where: {
        userId,
        metricDate: { gte: startDate, lte: endDate },
      },
    });

    // Aggregate rolled up metrics
    let searchesCount = dailyMetrics.reduce((sum, d) => sum + d.searchesCount, 0);
    let profilesViewed = dailyMetrics.reduce((sum, d) => sum + d.profilesViewed, 0);
    let candidatesSaved = dailyMetrics.reduce((sum, d) => sum + d.candidatesSaved, 0);
    let cvsDownloaded = dailyMetrics.reduce((sum, d) => sum + d.cvsDownloaded, 0);
    let cvsRequested = dailyMetrics.reduce((sum, d) => sum + d.cvsRequested, 0);
    let contactsRecorded = dailyMetrics.reduce((sum, d) => sum + d.contactsRecorded, 0);
    let notesCreated = dailyMetrics.reduce((sum, d) => sum + d.notesCreated, 0);

    // Also include live un-rolled events from today
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const liveEvents = await prisma.analyticsEvent.groupBy({
      by: ['eventType'],
      where: {
        actorUserId: userId,
        timestamp: { gte: todayStart },
      },
      _count: { _all: true },
    });

    for (const group of liveEvents) {
      const count = group._count._all;
      switch (group.eventType) {
        case AnalyticsEventType.SEARCH_PERFORMED:
          searchesCount += count;
          break;
        case AnalyticsEventType.CANDIDATE_VIEWED:
          profilesViewed += count;
          break;
        case AnalyticsEventType.CANDIDATE_SAVED:
          candidatesSaved += count;
          break;
        case AnalyticsEventType.CV_DOWNLOADED:
          cvsDownloaded += count;
          break;
        case AnalyticsEventType.CV_REQUESTED:
          cvsRequested += count;
          break;
        case AnalyticsEventType.CONTACT_RECORDED:
          contactsRecorded += count;
          break;
        case AnalyticsEventType.NOTE_CREATED:
          notesCreated += count;
          break;
      }
    }

    // Derived conversion metric: Save-to-Contact conversion
    const saveToContactRate = candidatesSaved > 0
      ? Number(((contactsRecorded / candidatesSaved) * 100).toFixed(1))
      : 0.0;

    // SLA Tracker: Pending CV Requests sent > 48 hours ago
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const pendingCvRequestsOverdue = await prisma.candidate.count({
      where: {
        status: 'CV_REQUESTED',
        updatedAt: { lte: fortyEightHoursAgo },
        recruitmentRecords: {
          some: {
            userId,
          },
        },
      },
    });

    const result = {
      timeframe,
      dateRange: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      metrics: {
        searchesCount,
        profilesViewed,
        candidatesSaved,
        cvsDownloaded,
        cvsRequested,
        contactsRecorded,
        notesCreated,
        saveToContactRate,
        pendingCvRequestsOverdue,
      },
      computedAt: new Date().toISOString(),
    };

    // Cache in Redis for 5 minutes
    await redis.set(cacheKey, JSON.stringify(result), 'EX', 300);

    return result;
  }

  /**
   * 3. Organization Team Intelligence (/api/analytics/organization)
   * Strictly enforces tenant scoping (Scenario 5)
   */
  async getOrganizationAnalytics(orgId: string, timeframe: TimeframeOption = '30d') {
    if (!orgId) {
      throw new Error('Tenant organization ID is required');
    }

    const cacheKey = `analytics:org:${orgId}:${timeframe}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {}
    }

    const { startDate, endDate } = this.resolveDateRange(timeframe);

    // Query historical rolled-up daily metrics for the org
    const dailyMetrics = await prisma.dailyOrganizationMetrics.findMany({
      where: {
        organizationId: orgId,
        metricDate: { gte: startDate, lte: endDate },
      },
    });

    let totalSearches = dailyMetrics.reduce((sum, d) => sum + d.totalSearches, 0);
    let totalProfilesViewed = dailyMetrics.reduce((sum, d) => sum + d.totalProfilesViewed, 0);
    let totalSaves = dailyMetrics.reduce((sum, d) => sum + d.totalSaves, 0);
    let totalCvDownloads = dailyMetrics.reduce((sum, d) => sum + d.totalCvDownloads, 0);
    let totalCvRequests = dailyMetrics.reduce((sum, d) => sum + d.totalCvRequests, 0);
    let totalContacts = dailyMetrics.reduce((sum, d) => sum + d.totalContacts, 0);
    let activePipelines = dailyMetrics.reduce((sum, d) => Math.max(sum, d.activePipelines), 0);

    // Add today's live events
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const liveEvents = await prisma.analyticsEvent.groupBy({
      by: ['eventType'],
      where: {
        organizationId: orgId,
        timestamp: { gte: todayStart },
      },
      _count: { _all: true },
    });

    for (const group of liveEvents) {
      const count = group._count._all;
      switch (group.eventType) {
        case AnalyticsEventType.SEARCH_PERFORMED:
          totalSearches += count;
          break;
        case AnalyticsEventType.CANDIDATE_VIEWED:
          totalProfilesViewed += count;
          break;
        case AnalyticsEventType.CANDIDATE_SAVED:
          totalSaves += count;
          break;
        case AnalyticsEventType.CV_DOWNLOADED:
          totalCvDownloads += count;
          break;
        case AnalyticsEventType.CV_REQUESTED:
          totalCvRequests += count;
          break;
        case AnalyticsEventType.CONTACT_RECORDED:
          totalContacts += count;
          break;
      }
    }

    // Active recruiters in organization for the timeframe
    const activeRecruiterCount = await prisma.organizationMembership.count({
      where: {
        organizationId: orgId,
        status: 'ACTIVE',
      },
    });

    // Multi-Dimensional Balanced Productivity Matrix
    const discoveryThroughput = totalSearches > 0
      ? Number((totalProfilesViewed / totalSearches).toFixed(2))
      : 0.0;
    const shortlistingSelectivity = totalProfilesViewed > 0
      ? Number(((totalSaves / totalProfilesViewed) * 100).toFixed(1))
      : 0.0;
    const outreachEngagement = totalSaves > 0
      ? Number(((totalContacts / totalSaves) * 100).toFixed(1))
      : 0.0;
    const cvUtilization = totalContacts > 0
      ? Number((totalCvDownloads / totalContacts).toFixed(2))
      : 0.0;

    const result = {
      organizationId: orgId,
      timeframe,
      dateRange: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      metrics: {
        activeRecruiters: activeRecruiterCount,
        totalSearches,
        totalProfilesViewed,
        totalSaves,
        totalCvDownloads,
        totalCvRequests,
        totalContacts,
        activePipelines,
        balancedScorecard: {
          discoveryThroughput,       // Profiles / Searches
          shortlistingSelectivity,   // Saves / Views (%)
          outreachEngagement,        // Contacts / Saves (%)
          cvUtilization,             // CV Downloads / Contacts
        },
      },
      computedAt: new Date().toISOString(),
    };

    await redis.set(cacheKey, JSON.stringify(result), 'EX', 300);

    return result;
  }

  /**
   * 4. Per-Recruiter Breakdown for Org Admin
   * Preserves privacy: no private note text or unshared CRM fields (Deliverable N)
   */
  async getOrgRecruitersMetrics(orgId: string, timeframe: TimeframeOption = '30d', limit = 50) {
    if (!orgId) throw new Error('Tenant organization ID is required');

    const { startDate, endDate } = this.resolveDateRange(timeframe);

    // Get active members of the organization
    const members = await prisma.organizationMembership.findMany({
      where: { organizationId: orgId, status: 'ACTIVE' },
      include: {
        user: { select: { id: true, displayName: true, email: true } },
      },
      take: limit,
    });

    const recruiterStats = await Promise.all(
      members.map(async (m) => {
        const metrics = await prisma.dailyRecruiterMetrics.findMany({
          where: {
            userId: m.userId,
            organizationId: orgId,
            metricDate: { gte: startDate, lte: endDate },
          },
        });

        const searches = metrics.reduce((sum, d) => sum + d.searchesCount, 0);
        const views = metrics.reduce((sum, d) => sum + d.profilesViewed, 0);
        const saves = metrics.reduce((sum, d) => sum + d.candidatesSaved, 0);
        const downloads = metrics.reduce((sum, d) => sum + d.cvsDownloaded, 0);
        const contacts = metrics.reduce((sum, d) => sum + d.contactsRecorded, 0);
        const notes = metrics.reduce((sum, d) => sum + d.notesCreated, 0);

        return {
          userId: m.userId,
          displayName: m.user.displayName,
          email: m.user.email,
          role: m.role,
          searches,
          views,
          saves,
          downloads,
          contacts,
          notes,
        };
      })
    );

    return {
      organizationId: orgId,
      timeframe,
      recruiters: recruiterStats,
    };
  }

  /**
   * 5. Hybrid Recruitment Funnel (Deliverable H)
   * Observable Automated Stages + Declared CRM Stages
   */
  async getOrgFunnelAnalytics(orgId: string, timeframe: TimeframeOption = '30d') {
    if (!orgId) throw new Error('Tenant organization ID is required');

    const orgAnalytics = await this.getOrganizationAnalytics(orgId, timeframe);

    // Declared CRM pipeline stages (self-reported via RecruitmentRecord)
    const stageCounts = await prisma.recruitmentRecord.groupBy({
      by: ['stage'],
      where: { organizationId: orgId },
      _count: { _all: true },
    });

    const stageMap: Record<string, number> = {};
    for (const sc of stageCounts) {
      stageMap[sc.stage] = sc._count._all;
    }

    return {
      organizationId: orgId,
      timeframe,
      // 1. 100% Platform-Observable Stages (Automated Telemetry)
      observableStages: [
        { stage: 'DISCOVERED', count: orgAnalytics.metrics.totalProfilesViewed, source: 'PLATFORM_TELEMETRY' },
        { stage: 'SHORTLISTED', count: orgAnalytics.metrics.totalSaves, source: 'PLATFORM_TELEMETRY' },
        { stage: 'CV_REQUESTED', count: orgAnalytics.metrics.totalCvRequests, source: 'PLATFORM_TELEMETRY' },
        { stage: 'CV_DOWNLOADED', count: orgAnalytics.metrics.totalCvDownloads, source: 'PLATFORM_TELEMETRY' },
        { stage: 'CONTACT_LOGGED', count: orgAnalytics.metrics.totalContacts, source: 'PLATFORM_TELEMETRY' },
      ],
      // 2. Recruiter-Declared Outcomes (CRM Manual Input)
      declaredStages: [
        { stage: 'SCREENING', count: stageMap['SCREENING'] || 0, source: 'RECRUITER_SELF_REPORTED' },
        { stage: 'INTERVIEW', count: stageMap['INTERVIEW'] || 0, source: 'RECRUITER_SELF_REPORTED' },
        { stage: 'OFFER', count: stageMap['OFFER'] || 0, source: 'RECRUITER_SELF_REPORTED' },
        { stage: 'HIRED', count: stageMap['HIRED'] || 0, source: 'RECRUITER_SELF_REPORTED' },
      ],
    };
  }

  /**
   * 6. Platform Admin Macro Overview (/api/analytics/platform/overview)
   */
  async getPlatformOverview(timeframe: TimeframeOption = '30d') {
    const cacheKey = `analytics:platform:overview:${timeframe}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {}
    }

    const { startDate, endDate } = this.resolveDateRange(timeframe);

    // 1. Canonical Candidate Repository Status
    const totalCandidates = await prisma.candidate.count();
    const candidatesWithCv = await prisma.candidate.count({ where: { hasCv: true } });
    const candidatesWithoutCv = totalCandidates - candidatesWithCv;

    // 2. Active User Counts (DAU/WAU/MAU)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const dau = await prisma.user.count({ where: { lastLoginAt: { gte: oneDayAgo } } });
    const wau = await prisma.user.count({ where: { lastLoginAt: { gte: sevenDaysAgo } } });
    const mau = await prisma.user.count({ where: { lastLoginAt: { gte: thirtyDaysAgo } } });

    // 3. Platform Rollup Aggregates
    const platformDaily = await prisma.dailyPlatformMetrics.findMany({
      where: { metricDate: { gte: startDate, lte: endDate } },
    });

    const totalSearches = platformDaily.reduce((sum, d) => sum + d.totalSearches, 0);
    const zeroResultSearches = platformDaily.reduce((sum, d) => sum + d.zeroResultSearches, 0);
    const totalCvDownloads = platformDaily.reduce((sum, d) => sum + d.totalCvDownloads, 0);
    const totalCvRequests = platformDaily.reduce((sum, d) => sum + d.totalCvRequests, 0);
    const cvsUploaded = platformDaily.reduce((sum, d) => sum + d.cvsUploaded, 0);

    const zeroResultRate = totalSearches > 0
      ? Number(((zeroResultSearches / totalSearches) * 100).toFixed(1))
      : 0.0;
    const cvFulfillmentRate = totalCvRequests > 0
      ? Number(((cvsUploaded / totalCvRequests) * 100).toFixed(1))
      : 0.0;

    const activeOrgs = await prisma.organization.count({ where: { status: 'ACTIVE' } });

    const result = {
      timeframe,
      repository: {
        totalCandidates,
        candidatesWithCv,
        candidatesWithoutCv,
        cvCoveragePercentage: totalCandidates > 0 ? Number(((candidatesWithCv / totalCandidates) * 100).toFixed(1)) : 0.0,
      },
      engagement: {
        dau,
        wau,
        mau,
        activeOrganizations: activeOrgs,
      },
      marketplaceHealth: {
        totalSearches,
        zeroResultSearches,
        zeroResultRate,
        totalCvDownloads,
        totalCvRequests,
        cvsUploaded,
        cvFulfillmentRate,
      },
      computedAt: new Date().toISOString(),
    };

    await redis.set(cacheKey, JSON.stringify(result), 'EX', 300);

    return result;
  }

  /**
   * 7. Platform Admin Growth Velocity (/api/analytics/platform/growth)
   */
  async getPlatformGrowth(timeframe: TimeframeOption = '30d') {
    const { startDate, endDate } = this.resolveDateRange(timeframe);

    const dailyMetrics = await prisma.dailyPlatformMetrics.findMany({
      where: { metricDate: { gte: startDate, lte: endDate } },
      orderBy: { metricDate: 'asc' },
    });

    return {
      timeframe,
      trend: dailyMetrics.map((d) => ({
        date: d.metricDate.toISOString().split('T')[0],
        newCandidates: d.newCandidatesCount,
        newUsers: d.newUsersCount,
        searches: d.totalSearches,
        downloads: d.totalCvDownloads,
      })),
    };
  }

  /**
   * 8. Platform Admin CV Processing Health (/api/analytics/platform/processing-health)
   */
  async getPlatformProcessingHealth() {
    const docCounts = await prisma.candidateDocument.groupBy({
      by: ['processingStatus'],
      _count: { _all: true },
    });

    const breakdown: Record<string, number> = {};
    let totalDocs = 0;
    for (const d of docCounts) {
      breakdown[d.processingStatus] = d._count._all;
      totalDocs += d._count._all;
    }

    const completed = breakdown['COMPLETED'] || 0;
    const failed = breakdown['FAILED'] || 0;
    const successRate = totalDocs > 0 ? Number(((completed / totalDocs) * 100).toFixed(1)) : 100.0;

    return {
      totalDocuments: totalDocs,
      statusBreakdown: breakdown,
      successRatePercentage: successRate,
      triageRequiredCount: failed,
      timestamp: new Date().toISOString(),
    };
  }
}

export const analyticsService = new AnalyticsService();
