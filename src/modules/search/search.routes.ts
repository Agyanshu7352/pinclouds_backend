// ============================================================================
// Pinclouds — Candidate Search Express Routes (PROMPT 05)
// ============================================================================

import { Router } from 'express';
import { searchController } from './search.controller';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission, requireAccountType } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  searchCandidatesRequestSchema,
  searchSuggestionsQuerySchema,
} from './search.schema';

const router = Router();

// ---------------------------------------------------------------------------
// Candidate Discovery Routes
// ---------------------------------------------------------------------------

// POST /api/search (or /api/candidates/search)
router.post(
  '/',
  authenticate,
  requirePermission('candidate:search'),
  validateRequest({ body: searchCandidatesRequestSchema }),
  searchController.search
);

// GET /api/search/suggestions
router.get(
  '/suggestions',
  authenticate,
  validateRequest({ query: searchSuggestionsQuerySchema }),
  searchController.suggestions
);

// POST /api/search/sync-all (Platform Admin only)
router.post(
  '/sync-all',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  searchController.syncAll
);

export default router;
