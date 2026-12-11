import { prisma } from '../../config/database';
import { AnalyticsEventType } from '@prisma/client';
import { analyticsService } from './analytics.service';
import { TimeframeOption } from './analytics.schema';

export class SearchAnalyticsService {
  /**
   * 1. Query Search Analytics: Top Queries & Zero-Result Gaps
   */
  async getSearchQueries(scope: { orgId?: string | null; userId?: string; platform?: boolean }, limit = 25, zeroResultsOnly = false) {
    // 1. Fetch from daily_search_metrics rollups
    const searchMetrics = scope.platform ? await prisma.dailySearchMetrics.findMany({
      orderBy: zeroResultsOnly ? { zeroResultCount: 'desc' } : { searchCount: 'desc' },
      take: limit,
    }) : [];

    // 2. Also incorporate live today search events
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const liveSearchEvents = await prisma.analyticsEvent.findMany({
      where: {
        eventType: AnalyticsEventType.SEARCH_PERFORMED,
        timestamp: { gte: todayStart },
         ...(scope.platform ? {} : scope.orgId ? { organizationId: scope.orgId } : { organizationId: null, actorUserId: scope.userId ?? '' }),
      },
      select: {
        metadata: true,
      },
      take: 200,
    });

    const liveQueryAggs: Record<string, { count: number; zeroResults: number }> = Object.create(null);
    for (const evt of liveSearchEvents) {
      const meta = (evt.metadata as any) || {};
      const query = (meta.normalizedQuery || meta.query || '').trim().toLowerCase();
      if (!query) continue;

      if (!liveQueryAggs[query]) {
        liveQueryAggs[query] = { count: 0, zeroResults: 0 };
      }
      liveQueryAggs[query].count++;
      if (meta.totalResults === 0) {
        liveQueryAggs[query].zeroResults++;
      }
    }

    // Merge rollups and live aggregates
    const mergedMap: Record<string, { query: string; searchCount: number; zeroResultCount: number; clickCount: number; actionCount: number }> = Object.create(null);

    for (const sm of searchMetrics) {
      mergedMap[sm.normalizedQuery] = {
        query: sm.normalizedQuery,
        searchCount: sm.searchCount,
        zeroResultCount: sm.zeroResultCount,
        clickCount: sm.clickCount,
        actionCount: sm.actionCount,
      };
    }

    for (const [q, live] of Object.entries(liveQueryAggs)) {
      if (!mergedMap[q]) {
        mergedMap[q] = { query: q, searchCount: 0, zeroResultCount: 0, clickCount: 0, actionCount: 0 };
      }
      mergedMap[q].searchCount += live.count;
      mergedMap[q].zeroResultCount += live.zeroResults;
    }

    let results = Object.values(mergedMap);
    if (zeroResultsOnly) {
      results = results.filter((r) => r.zeroResultCount > 0).sort((a, b) => b.zeroResultCount - a.zeroResultCount);
    } else {
      results.sort((a, b) => b.searchCount - a.searchCount);
    }

    return {
      queries: results.slice(0, limit),
      count: results.slice(0, limit).length,
    };
  }

  /**
   * 2. Search Quality KPIs: ZRR, CTR, MRR & Refinement Rate (Deliverable G)
   */
  async getSearchQuality(scope: { orgId?: string | null; userId?: string; platform?: boolean }, timeframe: TimeframeOption = '30d') {
    const { startDate, endDate } = analyticsService.resolveDateRange(timeframe);

    // Fetch search performed events
    const searchEvents = await prisma.analyticsEvent.findMany({
      where: {
        eventType: AnalyticsEventType.SEARCH_PERFORMED,
        timestamp: { gte: startDate, lte: endDate },
         ...(scope.platform ? {} : scope.orgId ? { organizationId: scope.orgId } : { organizationId: null, actorUserId: scope.userId ?? '' }),
      },
      select: {
        id: true,
        actorUserId: true,
        queryId: true,
        timestamp: true,
        metadata: true,
      },
    });

    const totalSearches = searchEvents.length;
    let zeroResultSearches = 0;

    for (const s of searchEvents) {
      const meta = (s.metadata as any) || {};
      if (meta.totalResults === 0) {
        zeroResultSearches++;
      }
    }

    // Fetch click events
    const clickEvents = await prisma.analyticsEvent.findMany({
      where: {
        eventType: AnalyticsEventType.SEARCH_RESULT_CLICKED,
        timestamp: { gte: startDate, lte: endDate },
         ...(scope.platform ? {} : scope.orgId ? { organizationId: scope.orgId } : { organizationId: null, actorUserId: scope.userId ?? '' }),
      },
      select: {
        metadata: true,
      },
    });

    const totalClicks = clickEvents.length;

    // Calculate MRR (Mean Reciprocal Rank)
    let reciprocalRankSum = 0;
    let clicksWithRank = 0;
    for (const c of clickEvents) {
      const meta = (c.metadata as any) || {};
      const rank = meta.rank || meta.resultRank;
      if (typeof rank === 'number' && rank > 0) {
        reciprocalRankSum += 1.0 / rank;
        clicksWithRank++;
      }
    }

    const meanReciprocalRank = clicksWithRank > 0
      ? Number((reciprocalRankSum / clicksWithRank).toFixed(2))
      : 0.0;

    // Calculate Zero-Result Rate (ZRR) & CTR
    const zeroResultRate = totalSearches > 0
      ? Number(((zeroResultSearches / totalSearches) * 100).toFixed(1))
      : 0.0;

    const clickThroughRate = totalSearches > 0
      ? Number(((totalClicks / totalSearches) * 100).toFixed(1))
      : 0.0;

    // Estimate Query Refinement Rate (sequential queries by same user within 30s)
    let refinedQueriesCount = 0;
    const sortedSearches = [...searchEvents].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    for (let i = 1; i < sortedSearches.length; i++) {
      const prev = sortedSearches[i - 1];
      const curr = sortedSearches[i];
      if (prev.actorUserId && prev.actorUserId === curr.actorUserId) {
        const timeDiffSeconds = (curr.timestamp.getTime() - prev.timestamp.getTime()) / 1000;
        if (timeDiffSeconds <= 30 && timeDiffSeconds > 0) {
          refinedQueriesCount++;
        }
      }
    }

    const queryRefinementRate = totalSearches > 1
      ? Number(((refinedQueriesCount / totalSearches) * 100).toFixed(1))
      : 0.0;

    return {
      timeframe,
      metrics: {
        totalSearches,
        zeroResultSearches,
        zeroResultRate,          // ZRR (%)
        totalClicks,
        clickThroughRate,        // CTR (%)
        meanReciprocalRank,      // MRR (0.0 to 1.0)
        queryRefinementRate,     // (%) Refined within 30s
      },
      dateRange: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    };
  }
}

export const searchAnalyticsService = new SearchAnalyticsService();

