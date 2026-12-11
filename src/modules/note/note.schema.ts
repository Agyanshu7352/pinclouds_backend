import { z } from 'zod';

export const createNoteSchema = z.object({
  content: z.string().min(1, 'Note content cannot be empty').max(5000),
  visibility: z.enum(['TEAM', 'PRIVATE']).optional().default('TEAM'),
});

export const candidateIdParamsSchema = z.object({
  candidateId: z.string().min(1),
});

export const noteIdParamsSchema = z.object({
  id: z.string().uuid(),
});

