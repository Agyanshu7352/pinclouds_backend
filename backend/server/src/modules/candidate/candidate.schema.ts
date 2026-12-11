// ============================================================================
// Pinclouds — Candidate Zod Validation Schemas
// ============================================================================

import { z } from 'zod';

export const listCandidatesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  hasCv: z
    .union([z.boolean(), z.enum(['true', 'false', 'all'])])
    .optional()
    .transform((val) => (val === true || val === 'true' ? true : val === false || val === 'false' ? false : undefined)),
  cvStatus: z
    .enum(['WITH_CV', 'WITHOUT_CV', 'ALL', 'with_cv', 'without_cv', 'all'])
    .optional(),
  view: z
    .enum(['WITH_CV', 'WITHOUT_CV', 'ALL', 'with_cv', 'without_cv', 'all'])
    .optional(),
  minExperienceYears: z.coerce.number().min(0).optional(),
  maxExperienceYears: z.coerce.number().min(0).optional(),
  skills: z
    .string()
    .optional()
    .transform((val) => (val ? val.split(',').map((s) => s.trim().toLowerCase()) : undefined)),
  status: z
    .enum([
      'IMPORTED_WITHOUT_CV',
      'AVAILABLE_WITH_CV',
      'AVAILABLE_WITHOUT_CV',
      'CV_REQUESTED',
      'CV_UPLOADED',
      'CV_PROCESSING',
      'PROCESSING_FAILED',
      'DUPLICATE_PENDING_REVIEW',
      'MERGED',
      'DEACTIVATED',
      'ALL',
    ])
    .optional(),
});

export const candidateIdParamSchema = z.object({
  id: z.string().uuid({ message: 'Invalid candidate ID' }),
});

export const magicTokenParamSchema = z.object({
  token: z.string().min(10, { message: 'Invalid or missing magic upload token' }),
});

export const createCandidateSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().max(100).optional(),
  email: z.string().trim().email('Invalid email address'),
  phone: z.string().trim().min(7, 'Invalid phone number').max(20),
  currentJobTitle: z.string().trim().max(150).optional(),
  currentCompany: z.string().trim().max(150).optional(),
  currentCity: z.string().trim().max(100).optional(),
  currentState: z.string().trim().max(100).optional(),
  currentCountry: z.string().trim().max(100).default('India'),
  linkedinUrl: z.string().trim().url().optional().or(z.literal('')),
  skills: z.array(z.string().trim()).default([]),
  experiences: z
    .array(
      z.object({
        companyName: z.string().trim().min(1),
        jobTitle: z.string().trim().min(1),
        startDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
        endDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
        isCurrent: z.boolean().default(false),
        description: z.string().optional(),
        locationCity: z.string().optional(),
      })
    )
    .default([]),
  educations: z
    .array(
      z.object({
        institutionName: z.string().trim().min(1),
        degree: z.enum(['BACHELORS', 'MASTERS', 'DOCTORATE', 'DIPLOMA', 'SECONDARY', 'OTHER']).default('BACHELORS'),
        fieldOfStudy: z.string().optional(),
        startYear: z.number().int().min(1950).max(2100).optional(),
        endYear: z.number().int().min(1950).max(2100).optional().nullable(),
        gradeOrGpa: z.string().optional(),
      })
    )
    .default([]),
});

export const updateCandidateSchema = z.object({
  currentJobTitle: z.string().trim().max(150).optional(),
  currentCompany: z.string().trim().max(150).optional(),
  currentCity: z.string().trim().max(100).optional(),
  currentState: z.string().trim().max(100).optional(),
  currentCountry: z.string().trim().max(100).optional(),
  status: z
    .enum([
      'AVAILABLE_WITH_CV',
      'AVAILABLE_WITHOUT_CV',
      'CV_REQUESTED',
      'DEACTIVATED',
    ])
    .optional(),
  summary: z.string().optional(),
  headline: z.string().max(255).optional(),
  workModePreference: z.enum(['REMOTE', 'HYBRID', 'ONSITE', 'ANY']).optional(),
  willingToRelocate: z.boolean().optional(),
  preferredLocations: z.array(z.string().trim()).optional(),
});

export const cvUploadSelfSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').optional(),
  fileSizeBytes: z.number().int().min(1).optional(),
  mimeType: z
    .enum([
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
    ])
    .optional(),
  checksumSha256: z.string().length(64, 'Checksum must be 64-character SHA-256').optional(),
  storageKey: z.string().min(1, 'Storage key is required').optional(),
  rawExtractedText: z.string().optional(),
  extractedData: z
    .object({
      skills: z.array(z.string()).optional(),
      experiences: z
        .array(
          z.object({
            companyName: z.string(),
            jobTitle: z.string(),
            startDate: z.string(),
            endDate: z.string().optional().nullable(),
            isCurrent: z.boolean().optional(),
            description: z.string().optional(),
          })
        )
        .optional(),
      educations: z
        .array(
          z.object({
            institutionName: z.string(),
            degree: z.string().optional(),
            startYear: z.number().optional(),
            endYear: z.number().optional().nullable(),
          })
        )
        .optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
    })
    .optional(),
});

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid({ message: 'Invalid CV request ID' }),
});

export const cancelCvRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const mergeCandidatesSchema = z.object({
  survivingCandidateId: z.string().uuid({ message: 'Invalid surviving candidate ID' }),
  subordinateCandidateId: z.string().uuid({ message: 'Invalid subordinate candidate ID' }),
});
