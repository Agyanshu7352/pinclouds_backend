// ============================================================================
// Pinclouds — Recruiter Workspace Express Routes (PROMPT 06)
// ============================================================================

import { Router } from 'express';
import { workspaceController } from './workspace.controller';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  candidateIdParamSchema,
  candidateParamSchema,
  listIdParamSchema,
  listItemParamSchema,
  noteIdParamSchema,
  saveCandidateSchema,
  listSavedQuerySchema,
  createListSchema,
  addListItemSchema,
  createNoteSchema,
  updateNoteSchema,
  createContactEventSchema,
  updateStageSchema,
  createReportSchema,
  listActivityQuerySchema,
} from './workspace.schema';

const router = Router();

// All workspace routes require an authenticated user
router.use(authenticate);

// ---------------------------------------------------------------------------
// 1. Saved Candidates (Bookmarks)
// ---------------------------------------------------------------------------
router.post(
  '/saved/:candidateId',
  requirePermission('candidate:view'),
  validateRequest({
    params: candidateParamSchema,
    body: saveCandidateSchema.optional(),
  }),
  workspaceController.saveCandidate
);

router.delete(
  '/saved/:candidateId',
  requirePermission('candidate:view'),
  validateRequest({ params: candidateParamSchema }),
  workspaceController.unsaveCandidate
);

router.get(
  '/saved',
  requirePermission('candidate:view'),
  validateRequest({ query: listSavedQuerySchema }),
  workspaceController.listSaved
);

// Alternate candidate-scoped routes for bookmarks
router.post(
  '/candidates/:id/save',
  requirePermission('candidate:view'),
  validateRequest({
    params: candidateIdParamSchema,
    body: saveCandidateSchema.optional(),
  }),
  workspaceController.saveCandidate
);

router.delete(
  '/candidates/:id/save',
  requirePermission('candidate:view'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.unsaveCandidate
);

// ---------------------------------------------------------------------------
// 2. Candidate Lists
// ---------------------------------------------------------------------------
router.post(
  '/lists',
  requirePermission('list:manage'),
  validateRequest({ body: createListSchema }),
  workspaceController.createList
);

router.get(
  '/lists',
  requirePermission('list:manage'),
  workspaceController.listLists
);

router.get(
  '/lists/:id',
  requirePermission('list:manage'),
  validateRequest({ params: listIdParamSchema }),
  workspaceController.getListDetails
);

router.post(
  '/lists/:id/candidates',
  requirePermission('list:manage'),
  validateRequest({ params: listIdParamSchema, body: addListItemSchema }),
  workspaceController.addListItem
);

router.post(
  '/lists/:id/items',
  requirePermission('list:manage'),
  validateRequest({ params: listIdParamSchema, body: addListItemSchema }),
  workspaceController.addListItem
);

router.delete(
  '/lists/:id/candidates/:candidateId',
  requirePermission('list:manage'),
  validateRequest({ params: listItemParamSchema }),
  workspaceController.removeListItem
);

router.delete(
  '/lists/:id/items/:candidateId',
  requirePermission('list:manage'),
  validateRequest({ params: listItemParamSchema }),
  workspaceController.removeListItem
);

// ---------------------------------------------------------------------------
// 3. Recruiter Notes
// ---------------------------------------------------------------------------
router.post(
  '/candidates/:id/notes',
  requirePermission('note:create'),
  validateRequest({ params: candidateIdParamSchema, body: createNoteSchema }),
  workspaceController.createNote
);

router.get(
  '/candidates/:id/notes',
  requirePermission('note:read'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.listNotes
);

router.patch(
  '/notes/:noteId',
  requirePermission('note:create'),
  validateRequest({ params: noteIdParamSchema, body: updateNoteSchema }),
  workspaceController.updateNote
);

router.delete(
  '/notes/:noteId',
  requirePermission('note:delete'),
  validateRequest({ params: noteIdParamSchema }),
  workspaceController.deleteNote
);

// ---------------------------------------------------------------------------
// 4. Contact Outreach Events
// ---------------------------------------------------------------------------
router.post(
  '/candidates/:id/contacts',
  requirePermission('candidate:contact'),
  validateRequest({
    params: candidateIdParamSchema,
    body: createContactEventSchema,
  }),
  workspaceController.logContact
);

router.post(
  '/candidates/:id/contact-events',
  requirePermission('candidate:contact'),
  validateRequest({
    params: candidateIdParamSchema,
    body: createContactEventSchema,
  }),
  workspaceController.logContact
);

router.get(
  '/candidates/:id/contacts',
  requirePermission('candidate:contact'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.listContacts
);

router.get(
  '/candidates/:id/contact-events',
  requirePermission('candidate:contact'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.listContacts
);

// ---------------------------------------------------------------------------
// 5. Recruitment Pipeline Stage & Candidate Workspace Status
// ---------------------------------------------------------------------------
router.patch(
  '/candidates/:id/stage',
  requirePermission('candidate:view'),
  validateRequest({ params: candidateIdParamSchema, body: updateStageSchema }),
  workspaceController.updateStage
);

router.get(
  '/candidates/:id/workspace',
  requirePermission('candidate:view'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.getCandidateWorkspace
);

// ---------------------------------------------------------------------------
// 6. CV Download & Request
// ---------------------------------------------------------------------------
router.get(
  '/candidates/:id/cv/download',
  requirePermission('candidate:download'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.downloadCv
);

router.post(
  '/candidates/:id/cv/download',
  requirePermission('candidate:download'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.downloadCv
);

router.post(
  '/candidates/:id/cv/request',
  requirePermission('candidate:contact'),
  validateRequest({ params: candidateIdParamSchema }),
  workspaceController.requestCv
);

// ---------------------------------------------------------------------------
// 7. Activity Timeline & Data Correction Reporting
// ---------------------------------------------------------------------------
router.get(
  '/candidates/:id/activity',
  requirePermission('candidate:view'),
  validateRequest({
    params: candidateIdParamSchema,
    query: listActivityQuerySchema,
  }),
  workspaceController.getActivityTimeline
);

router.post(
  '/candidates/:id/report',
  validateRequest({ params: candidateIdParamSchema, body: createReportSchema }),
  workspaceController.submitReport
);

export default router;
