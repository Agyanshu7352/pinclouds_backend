import { z } from 'zod';
import { AnalyticsEventType } from '@prisma/client';

// ---------------------------------------------------------------------------
// 1. Telemetry Ingestion Schemas
// ---------------------------------------------------------------------------

export const trackEventSchema = z.object({
  eventType: z.nativeEnum(AnalyticsEventType),
  targetId: z.string().uuid().optional(),
  queryId: z.string().optional(),
  sessionToken: z.string().max(64).optional(),
  metadata: z.record(z.string(), z.any()).default({}),
  timestamp: z.string().datetime().optional(), // Allowed for offline/client queued events
});

export type TrackEventInput = z.infer<typeof trackEventSchema>;

// ---------------------------------------------------------------------------
// 2. Query Parameter Schemas (Timeframe & Pagination)
// ---------------------------------------------------------------------------

export const timeframeEnum = z.enum(['today', '7d', '30d', '90d', 'this_month']);
export type TimeframeOption = z.infer<typeof timeframeEnum>;

export const recruiterAnalyticsQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
});

export const orgAnalyticsQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
});

export const orgRecruitersQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
  limit: z.coerce.number().min(1).max(100).default(50),
});

export const orgFunnelQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
});

export const searchQueriesQuerySchema = z.object({
  limit: z.coerce.number().min(1).max(100).default(25),
  zeroResultsOnly: z.coerce.boolean().default(false),
});

export const searchQualityQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
});

export const platformAnalyticsQuerySchema = z.object({
  timeframe: timeframeEnum.default('30d'),
});

// ---------------------------------------------------------------------------
// 3. Rollup & Export Engine Schemas
// ---------------------------------------------------------------------------

export const triggerRollupSchema = z.object({
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD').optional(),
});

export const createReportExportSchema = z.object({
  exportType: z.enum(['RECRUITER_ACTIVITY', 'ORGANIZATION_SUMMARY', 'SEARCH_QUALITY', 'PLATFORM_GROWTH']),
  timeframe: z.enum(['7d', '30d', '90d']).default('30d'),
  format: z.enum(['CSV', 'JSON']).default('CSV'),
});

export const exportJobParamsSchema = z.object({
  jobId: z.string().uuid(),
});

// ---------------------------------------------------------------------------
// 4. Metric Registry & Formal Definitions (Deliverable J)
// ---------------------------------------------------------------------------

export interface MetricDefinition {
  metricId: string;
  name: string;
  version: string;
  description: string;
  formula: string;
  timeGrain: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  scope: 'PLATFORM' | 'ORGANIZATION' | 'RECRUITER';
  privacyLevel: 'PUBLIC' | 'ORG_PRIVATE' | 'PLATFORM_CONFIDENTIAL';
}

export const METRIC_REGISTRY: Record<string, MetricDefinition> = {
  active_recruiters_v1: {
    metricId: 'active_recruiters',
    name: 'Active Recruiters',
    version: '1.0.0',
    description: 'Distinct recruiters who conducted at least 1 search, profile view, save, or outreach within the timeframe.',
    formula: 'COUNT(DISTINCT actor_user_id) WHERE action IN (SEARCH, VIEW, SAVE, CONTACT)',
    timeGrain: 'DAILY',
    scope: 'ORGANIZATION',
    privacyLevel: 'ORG_PRIVATE',
  },
  search_to_action_rate_v1: {
    metricId: 'search_to_action_rate',
    name: 'Search-to-Action Rate',
    version: '1.0.0',
    description: 'Percentage of searches that generated a meaningful candidate workflow action (Save, Download, or Contact).',
    formula: '(Searches with >= 1 Save/Download/Contact / Total Searches) * 100%',
    timeGrain: 'DAILY',
    scope: 'PLATFORM',
    privacyLevel: 'PLATFORM_CONFIDENTIAL',
  },
  zero_result_rate_v1: {
    metricId: 'zero_result_rate',
    name: 'Zero-Result Rate (ZRR)',
    version: '1.0.0',
    description: 'Percentage of searches returning 0 candidates.',
    formula: '(Zero Result Searches / Total Searches) * 100%',
    timeGrain: 'DAILY',
    scope: 'PLATFORM',
    privacyLevel: 'PLATFORM_CONFIDENTIAL',
  },
  cv_fulfillment_rate_v1: {
    metricId: 'cv_fulfillment_rate',
    name: 'CV Fulfillment Rate',
    version: '1.0.0',
    description: 'Ratio of uploaded CVs against recruiter CV requests.',
    formula: '(COUNT(CV_UPLOADED) / COUNT(CV_REQUESTED)) * 100%',
    timeGrain: 'DAILY',
    scope: 'PLATFORM',
    privacyLevel: 'PLATFORM_CONFIDENTIAL',
  },
  personal_save_to_contact_v1: {
    metricId: 'personal_save_to_contact',
    name: 'Save-to-Contact Conversion',
    version: '1.0.0',
    description: 'Percentage of recruiter shortlisted candidates who received direct outreach.',
    formula: '(Contacts Logged / Candidates Saved) * 100%',
    timeGrain: 'DAILY',
    scope: 'RECRUITER',
    privacyLevel: 'ORG_PRIVATE',
  },
};

