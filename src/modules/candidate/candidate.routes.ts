// ============================================================================
// Pinclouds — Candidate Express Routes
// ============================================================================

import { Router } from 'express';
import { candidateController } from './candidate.controller';
import { authenticate } from '../../middleware/authenticate';
import {
  requireAccountType,
  requirePermission,
} from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  listCandidatesQuerySchema,
  candidateIdParamSchema,
  magicTokenParamSchema,
  createCandidateSchema,
  updateCandidateSchema,
  cvUploadSelfSchema,
  mergeCandidatesSchema,
} from './candidate.schema';

const router = Router();

// ---------------------------------------------------------------------------
// Public Magic Link CV Upload (Unauthenticated, token-guarded)
// ---------------------------------------------------------------------------
router.post(
  '/upload-cv/:token',
  validateRequest({
    params: magicTokenParamSchema,
    body: cvUploadSelfSchema,
  }),
  candidateController.submitCvUpload
);

// ---------------------------------------------------------------------------
// Authenticated Candidate Discovery & Profile Routes
// ---------------------------------------------------------------------------

// Search / list candidate directory
router.get(
  '/',
  authenticate,
  requirePermission('candidate:search'),
  validateRequest({ query: listCandidatesQuerySchema }),
  candidateController.list
);

// Admin / Recruiter manual candidate addition
router.post(
  '/',
  authenticate,
  validateRequest({ body: createCandidateSchema }),
  candidateController.create
);

// Platform Admin atomic candidate merge
router.post(
  '/merge',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({ body: mergeCandidatesSchema }),
  candidateController.merge
);

// Get single canonical candidate profile
router.get(
  '/:id',
  authenticate,
  requirePermission('candidate:view'),
  validateRequest({ params: candidateIdParamSchema }),
  candidateController.getById
);

// Admin update of candidate profile scalar attributes
router.patch(
  '/:id',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  validateRequest({
    params: candidateIdParamSchema,
    body: updateCandidateSchema,
  }),
  candidateController.update
);

// Reveal candidate contact information (audit logged)
router.post(
  '/:id/reveal-contact',
  authenticate,
  requirePermission('candidate:contact'),
  validateRequest({ params: candidateIdParamSchema }),
  candidateController.revealContact
);

// Request CV / generate secure upload link for candidate without CV
router.post(
  '/:id/request-cv',
  authenticate,
  requirePermission('candidate:contact'),
  validateRequest({ params: candidateIdParamSchema }),
  candidateController.requestCvLink
);

export default router;
