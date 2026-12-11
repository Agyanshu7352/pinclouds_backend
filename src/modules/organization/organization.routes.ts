import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireOrgAccess, requireOrgRole } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import * as controller from './organization.controller';
import { orgIdParamsSchema, updateOrganizationSchema } from './organization.schema';
import memberRoutes from '../member/member.routes';
import { orgInvitationRoutes } from '../invitation/invitation.routes';

const router = Router();

// GET /:id
router.get(
  '/:id',
  authenticate,
  requireOrgAccess(),
  validateRequest({ params: orgIdParamsSchema }),
  controller.get
);

// PATCH /:id
router.patch(
  '/:id',
  authenticate,
  requireOrgRole('ORG_ADMIN'),
  validateRequest({ params: orgIdParamsSchema, body: updateOrganizationSchema }),
  controller.update
);

// Member management
router.use('/:id/members', memberRoutes);

// Organization-scoped invitation management
router.use('/:id/invitations', orgInvitationRoutes);

export default router;
