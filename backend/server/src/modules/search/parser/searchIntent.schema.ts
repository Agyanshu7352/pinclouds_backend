// ============================================================================
// Pinclouds — SearchIntent Zod Schema (PROMPT 05)
// ============================================================================

import { z } from 'zod';

export const SearchIntentSchema = z.object({
  // Full-text free-form keywords (searched against tsvector)
  keywords: z.array(z.string().trim().max(50)).default([]),

  // Job title constraints
  jobTitles: z.array(z.string().trim().max(100)).default([]),

  // Skills constraints (Canonical Slugs)
  requiredSkills: z.array(z.string().trim().toLowerCase().max(50)).default([]),
  optionalSkills: z.array(z.string().trim().toLowerCase().max(50)).default([]),
  excludedSkills: z.array(z.string().trim().toLowerCase().max(50)).default([]),

  // Experience boundaries in Months
  minExperienceMonths: z.number().int().min(0).max(600).default(0),
  maxExperienceMonths: z.number().int().min(0).max(600).nullable().default(null),

  // Location criteria
  targetCities: z.array(z.string().trim().max(100)).default([]),
  includeRelocation: z.boolean().default(true),
  workModes: z.array(z.enum(['REMOTE', 'HYBRID', 'ONSITE', 'ANY'])).default([]),

  // Document availability
  cvAvailability: z.enum(['ANY', 'WITH_CV', 'WITHOUT_CV']).default('ANY'),

  // Company criteria
  targetCompanies: z.array(z.string().trim().max(100)).default([]),
  excludedCompanies: z.array(z.string().trim().max(100)).default([]),

  // Minimum candidate quality score (0 - 100)
  minQualityScore: z.number().int().min(0).max(100).default(0),
}).strict();

export type SearchIntent = z.infer<typeof SearchIntentSchema>;
