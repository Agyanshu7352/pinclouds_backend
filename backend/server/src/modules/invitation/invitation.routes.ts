import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate';
import { requireOrgRole } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  createInvitationSchema,
  acceptInvitationSchema,
  invitationTokenParamsSchema,
  invitationIdParamsSchema
} from './invitation.schema';
import * as controller from './invitation.controller';

export const orgInvitationRoutes = Router({ mergeParams: true });

orgInvitationRoutes.use(authenticate);
orgInvitationRoutes.use(requireOrgRole('ORG_ADMIN'));

orgInvitationRoutes.post(
  '/',
  validateRequest({ body: createInvitationSchema }),
  controller.create
);

orgInvitationRoutes.get(
  '/',
  controller.list
);

orgInvitationRoutes.delete(
  '/:invitationId',
  validateRequest({ params: invitationIdParamsSchema }),
  controller.revoke
);

orgInvitationRoutes.post(
  '/:invitationId/resend',
  validateRequest({ params: invitationIdParamsSchema }),
  controller.resend
);

const publicRouter = Router();

publicRouter.get(
  '/:token',
  validateRequest({ params: invitationTokenParamsSchema }),
  controller.getDetails
);

publicRouter.post(
  '/:token/accept',
  optionalAuthenticate,
  validateRequest({ params: invitationTokenParamsSchema, body: acceptInvitationSchema }),
  controller.accept
);


export default publicRouter;
