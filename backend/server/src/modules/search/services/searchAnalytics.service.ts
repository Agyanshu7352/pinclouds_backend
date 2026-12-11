// ============================================================================
// Pinclouds — Search Analytics & Observability Service (PROMPT 05)
// ============================================================================

import type { SearchIntent } from '../parser/searchIntent.schema';

export interface SearchTelemetryEvent {
  recruiterId?: string | null;
  organizationId?: string | null;
  queryType: 'STRUCTURED' | 'NATURAL_LANGUAGE';
  rawQuery?: string;
  intent: SearchIntent;
  resultCount: number;
  durationMs: number;
  cacheHit: boolean;
}

export class SearchAnalyticsService {
  /**
   * Records search execution metrics and detects anomalies
   */
  public logSearch(event: SearchTelemetryEvent): void {
    const isZeroResult = event.resultCount === 0;
    const isSlow = event.durationMs > 200;

    const logPayload = {
      level: isSlow ? 'WARN' : 'INFO',
      event: 'SEARCH_QUERY_EXECUTED',
      recruiterId: event.recruiterId || 'anonymous',
      organizationId: event.organizationId || null,
      queryType: event.queryType,
      rawQuery: event.rawQuery || null,
      requiredSkills: event.intent.requiredSkills,
      targetCities: event.intent.targetCities,
      minExperienceMonths: event.intent.minExperienceMonths,
      resultCount: event.resultCount,
      durationMs: event.durationMs,
      cacheHit: event.cacheHit,
      timestamp: new Date().toISOString(),
    };

    if (isSlow) {
      console.warn(`[SLOW SEARCH QUERY] Duration: ${event.durationMs}ms - Query: "${event.rawQuery || ''}"`, logPayload);
    } else if (isZeroResult) {
      console.info(`[ZERO RESULT SEARCH] Query: "${event.rawQuery || ''}"`, logPayload);
    } else {
      console.info(`[SEARCH QUERY] Result Count: ${event.resultCount} in ${event.durationMs}ms`, logPayload);
    }
  }
}

export const searchAnalyticsService = new SearchAnalyticsService();
