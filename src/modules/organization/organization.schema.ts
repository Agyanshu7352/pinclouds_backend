import { z } from 'zod';

export const orgIdParamsSchema = z.object({
  id: z.string().uuid('Invalid organization ID format'),
});

export const updateOrganizationSchema = z.object({
  name: z.string().min(1, 'Name must be at least 1 character').max(200, 'Name must not exceed 200 characters').optional(),
});
