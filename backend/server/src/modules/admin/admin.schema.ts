import { z } from 'zod';

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(25),
  status: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DISABLED']).optional(),
  accountType: z.enum(['PLATFORM_ADMIN', 'INDIVIDUAL', 'ORGANIZATION']).optional(),
  search: z.string().optional(),
});

export const updateUserSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DISABLED']),
});

export const userIdParamsSchema = z.object({
  userId: z.string().uuid(),
});

export const listOrganizationsQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(25),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DISABLED']).optional(),
  search: z.string().optional(),
});

export const orgIdParamsSchema = z.object({
  orgId: z.string().uuid(),
});
