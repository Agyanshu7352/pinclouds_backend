// ============================================================================
// Pinclouds — Recruiter Workspace Express Controller (PROMPT 06)
// ============================================================================

import { Request, Response, NextFunction } from 'express';
import { workspaceService } from './workspace.service';
import { createAuditLog } from '../../utils/audit';

export const workspaceController = {
  // ---------------------------------------------------------------------------
  // 1. Saved Candidates
  // ---------------------------------------------------------------------------
  async saveCandidate(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const { folderName } = req.body;
      const record = await workspaceService.saveCandidate(
        candidateId,
        req.auth!,
        folderName
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'CANDIDATE_SAVED',
        resourceType: 'CANDIDATE',
        resourceId: candidateId,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { folderName: record.folderName },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: record });
    } catch (error) {
      next(error);
    }
  },

  async unsaveCandidate(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const result = await workspaceService.unsaveCandidate(
        candidateId,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'CANDIDATE_UNSAVED',
        resourceType: 'CANDIDATE',
        resourceId: candidateId,
        organizationId: req.auth!.organizationId || undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },

  async listSaved(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await workspaceService.listSaved(
        req.query as any,
        req.auth!
      );
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 2. Candidate Lists
  // ---------------------------------------------------------------------------
  async createList(req: Request, res: Response, next: NextFunction) {
    try {
      const list = await workspaceService.createList(req.body, req.auth!);

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'LIST_CREATED',
        resourceType: 'CANDIDATE_LIST',
        resourceId: list.id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { name: list.name, visibility: list.visibility },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: list });
    } catch (error) {
      next(error);
    }
  },

  async listLists(req: Request, res: Response, next: NextFunction) {
    try {
      const lists = await workspaceService.listLists(req.auth!);
      res.status(200).json({ success: true, data: lists });
    } catch (error) {
      next(error);
    }
  },

  async getListDetails(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const list = await workspaceService.getListDetails(id, req.auth!);
      res.status(200).json({ success: true, data: list });
    } catch (error) {
      next(error);
    }
  },

  async addListItem(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { candidateId, notes } = req.body;
      const item = await workspaceService.addListItem(
        id,
        candidateId,
        notes,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'LIST_ITEM_ADDED',
        resourceType: 'CANDIDATE_LIST',
        resourceId: id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: item });
    } catch (error) {
      next(error);
    }
  },

  async removeListItem(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, candidateId } = req.params;
      const result = await workspaceService.removeListItem(
        id,
        candidateId,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'LIST_ITEM_REMOVED',
        resourceType: 'CANDIDATE_LIST',
        resourceId: id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 3. Notes
  // ---------------------------------------------------------------------------
  async createNote(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const { content, visibility } = req.body;
      const note = await workspaceService.createNote(
        candidateId,
        content,
        visibility,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'NOTE_CREATED',
        resourceType: 'CANDIDATE_NOTE',
        resourceId: note.id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId, visibility: note.visibility },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: note });
    } catch (error) {
      next(error);
    }
  },

  async listNotes(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const notes = await workspaceService.listNotes(candidateId, req.auth!);
      res.status(200).json({ success: true, data: notes });
    } catch (error) {
      next(error);
    }
  },

  async updateNote(req: Request, res: Response, next: NextFunction) {
    try {
      const { noteId } = req.params;
      const { content } = req.body;
      const note = await workspaceService.updateNote(
        noteId,
        content,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'NOTE_UPDATED',
        resourceType: 'CANDIDATE_NOTE',
        resourceId: noteId,
        organizationId: req.auth!.organizationId || undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: note });
    } catch (error) {
      next(error);
    }
  },

  async deleteNote(req: Request, res: Response, next: NextFunction) {
    try {
      const { noteId } = req.params;
      const result = await workspaceService.deleteNote(noteId, req.auth!);

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'NOTE_DELETED',
        resourceType: 'CANDIDATE_NOTE',
        resourceId: noteId,
        organizationId: req.auth!.organizationId || undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 4. Contact Events
  // ---------------------------------------------------------------------------
  async logContact(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const event = await workspaceService.logContact(
        candidateId,
        req.body,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'CONTACT_LOGGED',
        resourceType: 'CANDIDATE_CONTACT_EVENT',
        resourceId: event.id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: {
          candidateId,
          channel: event.channel,
          outcome: event.outcome,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: event });
    } catch (error) {
      next(error);
    }
  },

  async listContacts(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const contacts = await workspaceService.listContacts(
        candidateId,
        req.auth!
      );
      res.status(200).json({ success: true, data: contacts });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 5. Pipeline Stage & Workspace State
  // ---------------------------------------------------------------------------
  async updateStage(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const record = await workspaceService.updateStage(
        candidateId,
        req.body,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'STAGE_UPDATED',
        resourceType: 'RECRUITMENT_RECORD',
        resourceId: record.id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId, stage: record.stage, rating: record.rating },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(200).json({ success: true, data: record });
    } catch (error) {
      next(error);
    }
  },

  async getCandidateWorkspace(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const state = await workspaceService.getCandidateWorkspace(
        candidateId,
        req.auth!
      );
      res.status(200).json({ success: true, data: state });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 6. CV Download & Request
  // ---------------------------------------------------------------------------
  async downloadCv(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const downloadInfo = await workspaceService.getPresignedCvDownloadUrl(
        candidateId,
        req.auth!,
        req.ip
      );
      res.status(200).json({ success: true, data: downloadInfo });
    } catch (error) {
      next(error);
    }
  },

  async requestCv(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const cvRequest = await workspaceService.createCvRequest(
        candidateId,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'CV_REQUESTED',
        resourceType: 'CANDIDATE_CV_REQUEST',
        resourceId: cvRequest.requestId,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: cvRequest });
    } catch (error) {
      next(error);
    }
  },

  // ---------------------------------------------------------------------------
  // 7. Activity Timeline & Data Correction Reporting
  // ---------------------------------------------------------------------------
  async getActivityTimeline(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const activity = await workspaceService.getActivityTimeline(
        candidateId,
        req.query as any,
        req.auth!
      );
      res.status(200).json({ success: true, data: activity });
    } catch (error) {
      next(error);
    }
  },

  async submitReport(req: Request, res: Response, next: NextFunction) {
    try {
      const candidateId = req.params.candidateId || req.params.id;
      const report = await workspaceService.submitReport(
        candidateId,
        req.body,
        req.auth!
      );

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'CANDIDATE_REPORTED',
        resourceType: 'CANDIDATE_REPORT',
        resourceId: report.id,
        organizationId: req.auth!.organizationId || undefined,
        metadata: { candidateId, reason: report.reason },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({ success: true, data: report });
    } catch (error) {
      next(error);
    }
  },
};
