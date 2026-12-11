import { prisma } from '../../config/database';
import { redis } from '../../config/redis';
import { AnalyticsEventType } from '@prisma/client';

export class RollupService {
  /**
   * Daily Aggregation Engine (Scheduled / Backfill Worker)
   * Aggregates raw analytics_events into high-performance daily rollup tables.
   * Fully idempotent via upsert (Scenario 3 & Deliverable M).
   */
  async runDailyRollup(targetDate?: Date) {
    const dateToProcess = targetDate ? new Date(targetDate) : new Date(Date.now() - 24 * 60 * 60 * 1000);

    const year = dateToProcess.getUTCFullYear();
    const month = dateToProcess.getUTCMonth();
    const day = dateToProcess.getUTCDate();

    const startOfDay = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
    const metricDate = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));

    console.log(`[RollupEngine] Running daily aggregation for metricDate: ${metricDate.toISOString().split('T')[0]}`);

    // Fetch all events for the target day
    const events = await prisma.analyticsEvent.findMany({
      where: {
        timestamp: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });

    console.log(`[RollupEngine] Loaded ${events.length} raw events to aggregate.`);

    // -------------------------------------------------------------------------
    // 1. Rollup: DailyRecruiterMetrics
    // -------------------------------------------------------------------------
    const recruiterMap: Record<string, {
      userId: string;
      organizationId: string | null;
      searches: number;
      views: number;
      saves: number;
      downloads: number;
      requests: number;
      contacts: number;
      notes: number;
    }> = {};

    for (const evt of events) {
      if (!evt.actorUserId) continue;

      if (!recruiterMap[evt.actorUserId]) {
        recruiterMap[evt.actorUserId] = {
          userId: evt.actorUserId,
          organizationId: evt.organizationId || null,
          searches: 0,
          views: 0,
          saves: 0,
          downloads: 0,
          requests: 0,
          contacts: 0,
          notes: 0,
        };
      }

      const rec = recruiterMap[evt.actorUserId];
      switch (evt.eventType) {
        case AnalyticsEventType.SEARCH_PERFORMED:
          rec.searches++;
          break;
        case AnalyticsEventType.CANDIDATE_VIEWED:
          rec.views++;
          break;
        case AnalyticsEventType.CANDIDATE_SAVED:
          rec.saves++;
          break;
        case AnalyticsEventType.CV_DOWNLOADED:
          rec.downloads++;
          break;
        case AnalyticsEventType.CV_REQUESTED:
          rec.requests++;
          break;
        case AnalyticsEventType.CONTACT_RECORDED:
          rec.contacts++;
          break;
        case AnalyticsEventType.NOTE_CREATED:
          rec.notes++;
          break;
      }
    }

    let recruiterRowsUpdated = 0;
    for (const rec of Object.values(recruiterMap)) {
      await prisma.dailyRecruiterMetrics.upsert({
        where: {
          userId_metricDate: {
            userId: rec.userId,
            metricDate,
          },
        },
        create: {
          userId: rec.userId,
          organizationId: rec.organizationId,
          metricDate,
          searchesCount: rec.searches,
          profilesViewed: rec.views,
          candidatesSaved: rec.saves,
          cvsDownloaded: rec.downloads,
          cvsRequested: rec.requests,
          contactsRecorded: rec.contacts,
          notesCreated: rec.notes,
        },
        update: {
          searchesCount: rec.searches,
          profilesViewed: rec.views,
          candidatesSaved: rec.saves,
          cvsDownloaded: rec.downloads,
          cvsRequested: rec.requests,
          contactsRecorded: rec.contacts,
          notesCreated: rec.notes,
        },
      });
      recruiterRowsUpdated++;
    }

    // -------------------------------------------------------------------------
    // 2. Rollup: DailyOrganizationMetrics
    // -------------------------------------------------------------------------
    const orgMap: Record<string, {
      organizationId: string;
      activeUsers: Set<string>;
      searches: number;
      views: number;
      saves: number;
      downloads: number;
      requests: number;
      contacts: number;
    }> = {};

    for (const evt of events) {
      if (!evt.organizationId) continue;

      if (!orgMap[evt.organizationId]) {
        orgMap[evt.organizationId] = {
          organizationId: evt.organizationId,
          activeUsers: new Set(),
          searches: 0,
          views: 0,
          saves: 0,
          downloads: 0,
          requests: 0,
          contacts: 0,
        };
      }

      const org = orgMap[evt.organizationId];
      if (evt.actorUserId) org.activeUsers.add(evt.actorUserId);

      switch (evt.eventType) {
        case AnalyticsEventType.SEARCH_PERFORMED:
          org.searches++;
          break;
        case AnalyticsEventType.CANDIDATE_VIEWED:
          org.views++;
          break;
        case AnalyticsEventType.CANDIDATE_SAVED:
          org.saves++;
          break;
        case AnalyticsEventType.CV_DOWNLOADED:
          org.downloads++;
          break;
        case AnalyticsEventType.CV_REQUESTED:
          org.requests++;
          break;
        case AnalyticsEventType.CONTACT_RECORDED:
          org.contacts++;
          break;
      }
    }

    let orgRowsUpdated = 0;
    for (const org of Object.values(orgMap)) {
      const activePipelines = await prisma.recruitmentRecord.count({
        where: { organizationId: org.organizationId },
      });

      await prisma.dailyOrganizationMetrics.upsert({
        where: {
          organizationId_metricDate: {
            organizationId: org.organizationId,
            metricDate,
          },
        },
        create: {
          organizationId: org.organizationId,
          metricDate,
          activeRecruiters: org.activeUsers.size,
          totalSearches: org.searches,
          totalProfilesViewed: org.views,
          totalSaves: org.saves,
          totalCvDownloads: org.downloads,
          totalCvRequests: org.requests,
          totalContacts: org.contacts,
          activePipelines,
        },
        update: {
          activeRecruiters: org.activeUsers.size,
          totalSearches: org.searches,
          totalProfilesViewed: org.views,
          totalSaves: org.saves,
          totalCvDownloads: org.downloads,
          totalCvRequests: org.requests,
          totalContacts: org.contacts,
          activePipelines,
        },
      });
      orgRowsUpdated++;
    }

    // -------------------------------------------------------------------------
    // 3. Rollup: DailyPlatformMetrics
    // -------------------------------------------------------------------------
    const uniqueActors = new Set(events.map((e) => e.actorUserId).filter(Boolean));
    const uniqueOrgs = new Set(events.map((e) => e.organizationId).filter(Boolean));

    let platformSearches = 0;
    let platformZeroResults = 0;
    let platformCvDownloads = 0;
    let platformCvRequests = 0;
    let platformCvsUploaded = 0;

    for (const evt of events) {
      if (evt.eventType === AnalyticsEventType.SEARCH_PERFORMED) {
        platformSearches++;
        const meta = (evt.metadata as any) || {};
        if (meta.totalResults === 0) {
          platformZeroResults++;
        }
      } else if (evt.eventType === AnalyticsEventType.CV_DOWNLOADED) {
        platformCvDownloads++;
      } else if (evt.eventType === AnalyticsEventType.CV_REQUESTED) {
        platformCvRequests++;
      } else if (evt.eventType === AnalyticsEventType.CV_UPLOADED) {
        platformCvsUploaded++;
      }
    }

    const newCandidates = await prisma.candidate.count({
      where: {
        createdAt: { gte: startOfDay, lte: endOfDay },
      },
    });

    const newUsers = await prisma.user.count({
      where: {
        createdAt: { gte: startOfDay, lte: endOfDay },
      },
    });

    const docsProcessedToday = await prisma.candidateDocument.count({
      where: { createdAt: { gte: startOfDay, lte: endOfDay } },
    });
    const docsCompletedToday = await prisma.candidateDocument.count({
      where: {
        createdAt: { gte: startOfDay, lte: endOfDay },
        processingStatus: 'COMPLETED',
      },
    });

    const successRate = docsProcessedToday > 0
      ? Number(((docsCompletedToday / docsProcessedToday) * 100).toFixed(1))
      : 100.0;

    await prisma.dailyPlatformMetrics.upsert({
      where: { metricDate },
      create: {
        metricDate,
        dau: uniqueActors.size,
        wau: uniqueActors.size, // Incremental daily rollup snapshot
        mau: uniqueActors.size,
        activeOrganizations: uniqueOrgs.size,
        totalSearches: platformSearches,
        zeroResultSearches: platformZeroResults,
        totalCvDownloads: platformCvDownloads,
        totalCvRequests: platformCvRequests,
        cvsUploaded: platformCvsUploaded,
        cvProcessingSuccessRate: successRate,
        newCandidatesCount: newCandidates,
        newUsersCount: newUsers,
      },
      update: {
        dau: uniqueActors.size,
        activeOrganizations: uniqueOrgs.size,
        totalSearches: platformSearches,
        zeroResultSearches: platformZeroResults,
        totalCvDownloads: platformCvDownloads,
        totalCvRequests: platformCvRequests,
        cvsUploaded: platformCvsUploaded,
        cvProcessingSuccessRate: successRate,
        newCandidatesCount: newCandidates,
        newUsersCount: newUsers,
      },
    });

    // -------------------------------------------------------------------------
    // 4. Rollup: DailySearchMetrics
    // -------------------------------------------------------------------------
    const searchMap: Record<string, { query: string; searches: number; zeroResults: number; clicks: number; actions: number }> = {};

    for (const evt of events) {
      if (evt.eventType === AnalyticsEventType.SEARCH_PERFORMED) {
        const meta = (evt.metadata as any) || {};
        const query = (meta.normalizedQuery || meta.query || '').trim().toLowerCase();
        if (!query) continue;

        if (!searchMap[query]) {
          searchMap[query] = { query, searches: 0, zeroResults: 0, clicks: 0, actions: 0 };
        }
        searchMap[query].searches++;
        if (meta.totalResults === 0) {
          searchMap[query].zeroResults++;
        }
      } else if (evt.eventType === AnalyticsEventType.SEARCH_RESULT_CLICKED) {
        const meta = (evt.metadata as any) || {};
        const query = (meta.normalizedQuery || meta.query || '').trim().toLowerCase();
        if (query && searchMap[query]) {
          searchMap[query].clicks++;
        }
      }
    }

    let searchRowsUpdated = 0;
    for (const sm of Object.values(searchMap)) {
      await prisma.dailySearchMetrics.upsert({
        where: {
          normalizedQuery_metricDate: {
            normalizedQuery: sm.query.slice(0, 200),
            metricDate,
          },
        },
        create: {
          normalizedQuery: sm.query.slice(0, 200),
          metricDate,
          searchCount: sm.searches,
          zeroResultCount: sm.zeroResults,
          clickCount: sm.clicks,
          actionCount: sm.actions,
        },
        update: {
          searchCount: sm.searches,
          zeroResultCount: sm.zeroResults,
          clickCount: sm.clicks,
          actionCount: sm.actions,
        },
      });
      searchRowsUpdated++;
    }

    // Flush Redis analytics cache keys to reflect fresh rollups
    try {
      const keys = await redis.keys('analytics:*');
      if (keys && keys.length > 0) {
        await redis.del(...keys);
      }
    } catch (e) {}

    return {
      status: 'SUCCESS',
      metricDate: metricDate.toISOString().split('T')[0],
      eventsAggregated: events.length,
      recruiterRowsUpdated,
      orgRowsUpdated,
      searchRowsUpdated,
    };
  }
}

export const rollupService = new RollupService();
