// ============================================================================
// Pinclouds — Candidate Search Controller (PROMPT 05)
// ============================================================================

import type { Request, Response, NextFunction } from 'express';
import { searchService } from './search.service';
import { searchSyncService } from './services/searchSync.service';
import { createAuditLog } from '../../utils/audit';

export const searchController = {
  /**
   * Search candidates across structured filters and natural language intent
   */
  async search(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const results = await searchService.search(req.body, req.auth);

      // Audit log search execution
      if (req.auth?.userId) {
        await createAuditLog({
          actorId: req.auth.userId,
          actorType: 'USER',
          action: 'CANDIDATE_SEARCH_PERFORMED',
          resourceType: 'CANDIDATE_SEARCH',
          organizationId: req.auth.organizationId,
          metadata: {
            resultCount: results.items.length,
            query: req.body.query || null,
          },
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        });
      }

      res.json({
        success: true,
        data: results,
      });
    } catch (err) {
      next(err);
    }
  },

  /**
   * Autocomplete suggestions for search input
   */
  async suggestions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query.q as string;
      const type = (req.query.type as any) || 'all';
      const items = searchService.getSuggestions(q, type);

      res.json({
        success: true,
        data: items,
      });
    } catch (err) {
      next(err);
    }
  },

  /**
   * Backfill search documents for all candidates (Platform Admin)
   */
  async syncAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await searchSyncService.syncAllCandidates();

      if (req.auth?.userId) {
        await createAuditLog({
          actorId: req.auth.userId,
          actorType: 'PLATFORM_ADMIN',
          action: 'SEARCH_INDEX_BACKFILL_TRIGGERED',
          metadata: summary,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        });
      }

      res.json({
        success: true,
        message: 'Candidate search index synchronization completed.',
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  },
};
