import { Router } from 'express';
import { noteController } from './note.controller';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  createNoteSchema,
  candidateIdParamsSchema,
  noteIdParamsSchema,
} from './note.schema';

const router = Router();

// GET notes for candidate
router.get(
  '/candidates/:candidateId',
  authenticate,
  requirePermission('note:read'),
  validateRequest({ params: candidateIdParamsSchema }),
  noteController.list
);

// POST create note for candidate
router.post(
  '/candidates/:candidateId',
  authenticate,
  requirePermission('note:create'),
  validateRequest({ params: candidateIdParamsSchema, body: createNoteSchema }),
  noteController.create
);

// DELETE note
router.delete(
  '/:id',
  authenticate,
  requirePermission('note:delete'),
  validateRequest({ params: noteIdParamsSchema }),
  noteController.delete
);

export default router;

