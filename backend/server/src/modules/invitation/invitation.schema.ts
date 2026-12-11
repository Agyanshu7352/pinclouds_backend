import { z } from 'zod';

export const createInvitationSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  role: z.enum(['ORG_RECRUITER', 'ORG_ADMIN']).default('ORG_RECRUITER')
});

export const acceptInvitationSchema = z.object({
  password: z.string().optional(),
  displayName: z.string().min(1).max(100).optional()
});

export const invitationTokenParamsSchema = z.object({
  token: z.string()
});

export const invitationIdParamsSchema = z.object({
  invitationId: z.string().uuid()
});
