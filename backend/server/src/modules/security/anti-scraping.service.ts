import { redis } from '../../config/redis';
import { prisma } from '../../config/database';
import { IncidentSeverity, SecurityThreatType } from '@prisma/client';
import { AppError } from '../../middleware/errorHandler';

export type ScraperAction = 'ALLOW' | 'THROTTLE' | 'CHALLENGE' | 'SUSPEND';

export interface ScraperAssessment {
  riskScore: number;
  action: ScraperAction;
  delayMs: number;
  reasons: string[];
}

export class AntiScrapingService {
  /**
   * Track Search Activity and Evaluate Scraper Anomaly Risk
   */
  async evaluateSearchActivity(
    userId: string,
    page: number,
    pageSize: number,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ScraperAssessment> {
    const reasons: string[] = [];
    let riskScore = 0;

    // 1. Pagination Depth Guard (Ceiling: 1,000 maximum accessible candidates)
    const totalOffset = (page - 1) * pageSize;
    if (totalOffset > 1000) {
      riskScore += 45;
      reasons.push('DEEP_PAGINATION_LIMIT_EXCEEDED');
    } else if (page > 20) {
      riskScore += 20;
      reasons.push('HIGH_PAGINATION_DEPTH');
    }

    // 2. High-Velocity Search Rate Tracking (Redis sliding window 60s)
    const velocityKey = `scraper:vel:${userId}`;
    const now = Date.now();
    await redis.zremrangebyscore(velocityKey, 0, now - 60000);
    await redis.zadd(velocityKey, now, `${now}:${Math.random()}`);
    await redis.expire(velocityKey, 120);

    const searchesInLastMinute = await redis.zcard(velocityKey);

    if (searchesInLastMinute > 40) {
      riskScore += 50;
      reasons.push(`RAPID_SEARCH_VELOCITY_${searchesInLastMinute}_PER_MIN`);
    } else if (searchesInLastMinute > 25) {
      riskScore += 25;
      reasons.push('ELEVATED_SEARCH_VELOCITY');
    }

    // 3. Determine Progressive Enforcement Action
    let action: ScraperAction = 'ALLOW';
    let delayMs = 0;

    if (riskScore >= 85) {
      action = 'SUSPEND';
      // Automatically log high-priority security incident
      await this.logScraperIncident({
        userId,
        ipAddress,
        userAgent,
        severity: IncidentSeverity.CRITICAL,
        riskScore,
        reasons,
      });
    } else if (riskScore >= 60) {
      action = 'CHALLENGE';
      delayMs = 3000;
      await this.logScraperIncident({
        userId,
        ipAddress,
        userAgent,
        severity: IncidentSeverity.HIGH,
        riskScore,
        reasons,
      });
    } else if (riskScore >= 30) {
      action = 'THROTTLE';
      delayMs = 1500; // Artificial delay injection to break automated scrapers
    }

    return {
      riskScore,
      action,
      delayMs,
      reasons,
    };
  }

  /**
   * Log Scraper Anomaly Incident to SecurityIncident Table
   */
  private async logScraperIncident(input: {
    userId: string;
    ipAddress?: string;
    userAgent?: string;
    severity: IncidentSeverity;
    riskScore: number;
    reasons: string[];
  }) {
    try {
      await prisma.securityIncident.create({
        data: {
          severity: input.severity,
          threatType: SecurityThreatType.SCRAPER_ANOMALY,
          actorId: input.userId,
          ipAddress: input.ipAddress || null,
          userAgent: input.userAgent || null,
          endpoint: '/api/search/candidates',
          details: {
            riskScore: input.riskScore,
            reasons: input.reasons,
          },
        },
      });
    } catch (e: any) {
      console.warn('⚠️ Non-blocking security incident logging error:', e?.message || e);
    }
  }

  /**
   * Middleware / Helper to apply progressive throttling or block
   */
  async enforceAssessment(assessment: ScraperAssessment): Promise<void> {
    if (assessment.action === 'SUSPEND') {
      throw new AppError(
        403,
        'Access suspended due to automated scraping heuristics violation. Contact security support.',
        'SCRAPING_DETECTED'
      );
    }

    if (assessment.action === 'CHALLENGE') {
      throw new AppError(
        429,
        'Suspicious query velocity detected. Security challenge required before further search queries.',
        'SECURITY_CHALLENGE_REQUIRED'
      );
    }

    if (assessment.delayMs > 0) {
      // Artificial delay injection to degrade scraper throughput
      await new Promise((resolve) => setTimeout(resolve, assessment.delayMs));
    }
  }
}

export const antiScrapingService = new AntiScrapingService();
