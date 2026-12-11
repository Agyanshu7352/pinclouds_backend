import { z } from 'zod';
import {
  PrivacyRequestType,
  PrivacyRequestStatus,
  IncidentSeverity,
  SecurityThreatType,
} from '@prisma/client';

// ---------------------------------------------------------------------------
// 1. Privacy / DSAR Validation Schemas
// ---------------------------------------------------------------------------

export const createPrivacyRequestSchema = z.object({
  requestType: z.nativeEnum(PrivacyRequestType),
  targetType: z.enum(['USER', 'CANDIDATE']),
  targetId: z.string().uuid(),
  details: z.record(z.string(), z.any()).default({}),
});

export const updatePrivacyRequestSchema = z.object({
  status: z.nativeEnum(PrivacyRequestStatus),
  resolutionNotes: z.string().min(3).max(1000).optional(),
});

export const listPrivacyRequestsQuerySchema = z.object({
  targetType: z.enum(['USER', 'CANDIDATE']).optional(),
  targetId: z.string().uuid().optional(),
  status: z.nativeEnum(PrivacyRequestStatus).optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(25),
});

// ---------------------------------------------------------------------------
// 2. Multi-Factor Authentication (MFA) Schemas
// ---------------------------------------------------------------------------

export const mfaVerifySchema = z.object({
  token: z.string().length(6).regex(/^[0-9]+$/, 'TOTP token must be 6 digits').optional(),
  backupCode: z.string().min(8).max(12).optional(),
}).refine(data => data.token || data.backupCode, {
  message: 'Either TOTP token or backup code must be provided',
});

// ---------------------------------------------------------------------------
// 3. Security Incident Monitoring Schemas
// ---------------------------------------------------------------------------

export const listIncidentsQuerySchema = z.object({
  threatType: z.nativeEnum(SecurityThreatType).optional(),
  severity: z.nativeEnum(IncidentSeverity).optional(),
  resolved: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(25),
});

export const resolveIncidentSchema = z.object({
  resolutionNotes: z.string().min(3).max(500).optional(),
});
