// ============================================================================
// Pinclouds — Admin Metrics & System Health Service (PROMPT 08)
// High-performance tiered KPI rollups, Redis aggregate caching, and snapshots
// ============================================================================

import { prisma } from '../../../config/database';
import { redis } from '../../../config/redis';

const METRICS_CACHE_KEY = 'admin:metrics:kpis';
const METRICS_CACHE_TTL = 600; // 10 minutes

export class MetricsService {
  /**
   * Get operational KPI metrics with Redis tiering
   */
  async getPlatformMetrics(useCache = true) {
    if (useCache) {
      try {
        const cached = await redis.get(METRICS_CACHE_KEY);
        if (cached) {
          return { ...JSON.parse(cached), cached: true };
        }
      } catch (err) {
        console.warn('Redis cache read warning for metrics:', err);
      }
    }

    // Direct indexed aggregation queries
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalOrgs,
      activeOrgs,
      suspendedOrgs,
      totalCandidates,
      candidatesWithCv,
      candidatesWithoutCv,
      mergedCandidates,
      deactivatedCandidates,
      totalDocuments,
      failedDocuments,
      openQualityIssues,
      totalImports,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: 'ACTIVE' } }),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.organization.count(),
      prisma.organization.count({ where: { status: 'ACTIVE' } }),
      prisma.organization.count({ where: { status: 'SUSPENDED' } }),
      prisma.candidate.count(),
      prisma.candidate.count({ where: { hasCv: true } }),
      prisma.candidate.count({ where: { hasCv: false } }),
      prisma.candidate.count({ where: { status: 'MERGED' } }),
      prisma.candidate.count({ where: { status: 'DEACTIVATED' } }),
      prisma.candidateDocument.count(),
      prisma.candidateDocument.count({ where: { processingStatus: 'FAILED' } }),
      prisma.dataQualityIssue.count({ where: { status: 'OPEN' } }),
      prisma.importJob.count(),
    ]);

    const metricsData = {
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
      },
      organizations: {
        total: totalOrgs,
        active: activeOrgs,
        suspended: suspendedOrgs,
      },
      candidates: {
        total: totalCandidates,
        withCv: candidatesWithCv,
        withoutCv: candidatesWithoutCv,
        merged: mergedCandidates,
        deactivated: deactivatedCandidates,
      },
      documents: {
        total: totalDocuments,
        failed: failedDocuments,
      },
      dataQuality: {
        openIssues: openQualityIssues,
      },
      imports: {
        total: totalImports,
      },
      generatedAt: new Date().toISOString(),
      cached: false,
    };

    // Cache in Redis
    try {
      await redis.set(METRICS_CACHE_KEY, JSON.stringify(metricsData), 'EX', METRICS_CACHE_TTL);
    } catch (err) {
      console.warn('Redis cache write warning for metrics:', err);
    }

    return metricsData;
  }

  /**
   * Persist periodic metric snapshot for historical analytics
   */
  async recordMetricSnapshot(metricGroup = 'HOURLY_KPIS') {
    const metrics = await this.getPlatformMetrics(false);

    const snapshot = await prisma.systemMetricSnapshot.create({
      data: {
        metricGroup,
        metrics: metrics as any,
        snapshotAt: new Date(),
      },
    });

    return snapshot;
  }

  /**
   * Retrieve historical snapshots
   */
  async getHistoricalSnapshots(limit = 24) {
    return prisma.systemMetricSnapshot.findMany({
      take: limit,
      orderBy: { snapshotAt: 'desc' },
    });
  }
}

export const metricsService = new MetricsService();
