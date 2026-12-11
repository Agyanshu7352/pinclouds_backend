import { Request, Response, NextFunction } from 'express';
import { noteService } from './note.service';
import { createAuditLog } from '../../utils/audit';

export const noteController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { candidateId } = req.params;
      const notes = await noteService.listNotes(candidateId, req.auth!);
      res.json({ success: true, data: notes });
    } catch (error) {
      next(error);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { candidateId } = req.params;
      const { content, visibility } = req.body;
      const note = await noteService.createNote(candidateId, content, visibility, req.auth!);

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

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const result = await noteService.deleteNote(id, req.auth!);

      createAuditLog({
        actorId: req.auth!.userId,
        actorType: 'USER',
        action: 'NOTE_DELETED',
        resourceType: 'CANDIDATE_NOTE',
        resourceId: id,
        organizationId: req.auth!.organizationId || undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
};

