// ============================================================================
// Pinclouds — Candidate Search Request/Response Schemas (PROMPT 05)
// ============================================================================

import { z } from 'zod';

export const searchCandidatesRequestSchema = z.object({
  // Natural-language query string (e.g. "React developer with 3+ years in Kolkata")
  query: z.string().trim().max(300).optional(),

  // Structured Skills Filters
  skills: z
    .object({
      required: z.array(z.string().trim().max(50)).default([]),
      optional: z.array(z.string().trim().max(50)).default([]),
      excluded: z.array(z.string().trim().max(50)).default([]),
    })
    .optional(),

  // Structured Experience Filters
  experience: z
    .object({
      minMonths: z.number().int().min(0).max(600).optional(),
      maxMonths: z.number().int().min(0).max(600).optional(),
      minYears: z.number().min(0).max(50).optional(),
      maxYears: z.number().min(0).max(50).optional(),
    })
    .optional(),

  // Structured Location Filters
  location: z
    .object({
      cities: z.array(z.string().trim().max(100)).default([]),
      includeRelocation: z.boolean().default(true),
      workModes: z.array(z.enum(['REMOTE', 'HYBRID', 'ONSITE', 'ANY'])).default([]),
    })
    .optional(),

  // CV Availability
  cvAvailability: z.enum(['ANY', 'WITH_CV', 'WITHOUT_CV']).default('ANY'),

  // Target and Excluded Companies
  targetCompanies: z.array(z.string().trim().max(100)).default([]),
  excludedCompanies: z.array(z.string().trim().max(100)).default([]),

  // Minimum Quality Score (0 - 100)
  minQualityScore: z.number().int().min(0).max(100).default(0),

  // Pagination & Sorting
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().trim().optional(),
  sortBy: z
    .enum(['RELEVANCE', 'EXPERIENCE_DESC', 'EXPERIENCE_ASC', 'RECENTLY_UPDATED', 'QUALITY_SCORE'])
    .default('RELEVANCE'),
});

export const searchSuggestionsQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  type: z.enum(['skill', 'location', 'role', 'all']).default('all'),
});

export type SearchCandidatesRequest = z.infer<typeof searchCandidatesRequestSchema>;
export type SearchSuggestionsQuery = z.infer<typeof searchSuggestionsQuerySchema>;
