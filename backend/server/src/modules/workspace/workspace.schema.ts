// ============================================================================
// Pinclouds — Recruiter Workspace Zod Schemas (PROMPT 06)
// ============================================================================

import { z } from 'zod';

export const candidateIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const candidateParamSchema = z.object({
  candidateId: z.string().uuid(),
});

export const listIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const listItemParamSchema = z.object({
  id: z.string().uuid(), // listId
  candidateId: z.string().uuid(),
});

export const noteIdParamSchema = z.object({
  noteId: z.string().uuid(),
});

// ---------------------------------------------------------------------------
// 1. Saved Candidates
// ---------------------------------------------------------------------------
export const saveCandidateSchema = z.object({
  folderName: z.string().trim().max(100).default('General'),
});

export const listSavedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().trim().optional(),
  folderName: z.string().trim().optional(),
  scope: z.enum(['PERSONAL', 'TEAM']).default('PERSONAL'),
});

// ---------------------------------------------------------------------------
// 2. Candidate Lists
// ---------------------------------------------------------------------------
export const createListSchema = z.object({
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(1000).optional(),
  visibility: z.enum(['TEAM', 'PRIVATE']).default('TEAM'),
});

export const updateListSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  visibility: z.enum(['TEAM', 'PRIVATE']).optional(),
});

export const addListItemSchema = z.object({
  candidateId: z.string().uuid(),
  notes: z.string().trim().max(1000).optional(),
});

// ---------------------------------------------------------------------------
// 3. Notes
// ---------------------------------------------------------------------------
export const createNoteSchema = z.object({
  content: z.string().trim().min(1).max(10000),
  visibility: z.enum(['TEAM', 'PRIVATE']).default('TEAM'),
});

export const updateNoteSchema = z.object({
  content: z.string().trim().min(1).max(10000),
});

// ---------------------------------------------------------------------------
// 4. Contact Events
// ---------------------------------------------------------------------------
export const contactChannelEnum = z.enum([
  'PHONE',
  'EMAIL',
  'WHATSAPP',
  'LINKEDIN',
  'IN_PERSON',
  'OTHER',
]);

export const contactOutcomeEnum = z.enum([
  'CONNECTED_INTERESTED',
  'CONNECTED_NOT_INTERESTED',
  'NO_ANSWER',
  'VOICEMAIL',
  'WRONG_NUMBER',
  'CALLBACK_REQUESTED',
  'EMAIL_SENT',
  'MESSAGE_SENT',
]);

export const createContactEventSchema = z.object({
  channel: contactChannelEnum,
  outcome: contactOutcomeEnum,
  summaryNotes: z.string().trim().max(2000).optional(),
  followUpDate: z.string().datetime().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
});

// ---------------------------------------------------------------------------
// 5. Recruitment Pipeline Stage
// ---------------------------------------------------------------------------
export const recruitmentStageEnum = z.enum([
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'SCREENING',
  'INTERVIEW_SCHEDULED',
  'OFFER_EXTENDED',
  'HIRED',
  'REJECTED',
  'NOT_INTERESTED',
  'ARCHIVED',
]);

export const updateStageSchema = z.object({
  stage: recruitmentStageEnum,
  rating: z.number().int().min(1).max(5).optional(),
  folderName: z.string().trim().max(100).optional(),
  assignedTo: z.string().uuid().optional(),
});

// ---------------------------------------------------------------------------
// 6. Candidate Data Correction Report
// ---------------------------------------------------------------------------
export const reportReasonEnum = z.enum([
  'OUTDATED_COMPANY',
  'OUTDATED_DESIGNATION',
  'WRONG_CONTACT_INFO',
  'UNREACHABLE_OR_INACTIVE',
  'ALREADY_PLACED',
  'SUSPECTED_FAKE_PROFILE',
  'OTHER',
]);

export const createReportSchema = z.object({
  reason: reportReasonEnum,
  fieldName: z.string().trim().max(100).optional(),
  suggestedValue: z.string().trim().max(500).optional(),
  comments: z.string().trim().max(2000).optional(),
});

// ---------------------------------------------------------------------------
// 7. Activity Timeline Query
// ---------------------------------------------------------------------------
export const listActivityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().trim().optional(),
});

