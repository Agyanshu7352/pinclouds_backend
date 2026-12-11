import { z } from 'zod';

export const memberIdParamsSchema = z.object({
  memberId: z.string().uuid('Invalid member ID format'),
});

export const updateMemberSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  role: z.enum(['ORG_ADMIN', 'ORG_RECRUITER']).optional(),
}).refine(data => data.status || data.role, {
  message: 'At least one field (status or role) must be provided for update',
});

export const listMembersQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'REMOVED']).optional(),
});
