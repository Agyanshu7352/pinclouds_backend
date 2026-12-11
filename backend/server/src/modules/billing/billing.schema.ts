import { z } from 'zod';
import { BillingOwnerType, SubscriptionStatus, BillingInterval } from '@prisma/client';

// ---------------------------------------------------------------------------
// 1. Entitlement Keys & Quota Metrics Taxonomy (Deliverable B)
// ---------------------------------------------------------------------------

export enum EntitlementKey {
  // Discovery & Search Capabilities
  CANDIDATE_SEARCH_BASIC = 'candidate.search.basic',
  CANDIDATE_SEARCH_ADVANCED = 'candidate.search.advanced',
  CANDIDATE_SEARCH_AI_SEMANTIC = 'candidate.search.ai_semantic',

  // Workflow Capabilities
  CANDIDATE_BULK_IMPORT = 'candidate.bulk_import',
  CANDIDATE_EXPORT = 'candidate.export',
  ANALYTICS_ADVANCED_REPORTING = 'analytics.advanced_reporting',
  API_PUBLIC_ACCESS = 'api.public_access',
}

export enum QuotaKey {
  CV_DOWNLOADS = 'cv_downloads',
  CV_REQUESTS = 'cv_requests',
  SAVED_CANDIDATES = 'saved_candidates',
  RECRUITER_SEATS = 'recruiter_seats',
  BULK_IMPORTS = 'bulk_imports',
}

// ---------------------------------------------------------------------------
// 2. Default Free Policy (Deliverable D - Free MVP Mode)
// Generous caps to prevent scraping/abuse while providing complete free access
// ---------------------------------------------------------------------------

export const DEFAULT_FREE_POLICY = {
  features: {
    [EntitlementKey.CANDIDATE_SEARCH_BASIC]: true,
    [EntitlementKey.CANDIDATE_SEARCH_ADVANCED]: true,
    [EntitlementKey.CANDIDATE_SEARCH_AI_SEMANTIC]: true, // Fully enabled in free MVP
    [EntitlementKey.CANDIDATE_BULK_IMPORT]: true,
    [EntitlementKey.CANDIDATE_EXPORT]: true,
    [EntitlementKey.ANALYTICS_ADVANCED_REPORTING]: true,
    [EntitlementKey.API_PUBLIC_ACCESS]: false,
  },
  quotas: {
    [QuotaKey.CV_DOWNLOADS]: 2000,       // Generous anti-abuse cap per month
    [QuotaKey.CV_REQUESTS]: 5000,        // Monthly ceiling
    [QuotaKey.SAVED_CANDIDATES]: 10000,  // Workspace capacity
    [QuotaKey.RECRUITER_SEATS]: 50,      // Organization seats
    [QuotaKey.BULK_IMPORTS]: 50,         // Imports per month
  },
};

// ---------------------------------------------------------------------------
// 3. Validation Schemas (Input & Queries)
// ---------------------------------------------------------------------------

export const createPlanSchema = z.object({
  code: z.string().min(2).max(50).regex(/^[A-Z0-9_]+$/, 'Plan code must be uppercase alphanumeric'),
  name: z.string().min(2).max(100),
  description: z.string().optional(),
  isPublic: z.boolean().default(true),
  currency: z.string().length(3).default('INR'),
  amountInMinorUnits: z.coerce.number().min(0), // in Paise or Cents
  billingInterval: z.nativeEnum(BillingInterval).default(BillingInterval.MONTHLY),
  features: z.record(z.string(), z.boolean()).default({}),
  quotas: z.record(z.string(), z.number().min(0)).default({}),
});

export const createSubscriptionSchema = z.object({
  ownerType: z.nativeEnum(BillingOwnerType),
  organizationId: z.string().uuid().optional(),
  planCode: z.string(),
  paymentProvider: z.string().default('MOCK_STRIPE'),
});

export const cancelSubscriptionSchema = z.object({
  cancelAtPeriodEnd: z.boolean().default(true),
});

export const createEntitlementOverrideSchema = z.object({
  ownerType: z.nativeEnum(BillingOwnerType),
  ownerId: z.string().uuid(),
  featureKey: z.string().min(2).max(100),
  overrideType: z.enum(['BOOLEAN', 'QUOTA_BONUS']).default('BOOLEAN'),
  booleanValue: z.boolean().optional(),
  quotaBonus: z.number().int().min(1).optional(),
  validUntil: z.string().datetime(),
  reason: z.string().min(3).max(255),
});

export const webhookParamsSchema = z.object({
  provider: z.string().min(2).max(50),
});
