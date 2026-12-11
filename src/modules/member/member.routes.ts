import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireOrgRole } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import {
  memberIdParamsSchema,
  updateMemberSchema,
  listMembersQuerySchema,
} from './member.schema';
import * as controller from './member.controller';

const router = Router({ mergeParams: true });

router.get(
  '/',
  authenticate,
  requireOrgRole('ORG_ADMIN'),
  validateRequest({ query: listMembersQuerySchema }),
  controller.list
);

router.patch(
  '/:memberId',
  authenticate,
  requireOrgRole('ORG_ADMIN'),
  validateRequest({ params: memberIdParamsSchema, body: updateMemberSchema }),
  controller.update
);

router.delete(
  '/:memberId',
  authenticate,
  requireOrgRole('ORG_ADMIN'),
  validateRequest({ params: memberIdParamsSchema }),
  controller.remove
);

router.delete(
  '/:memberId/hard',
  authenticate,
  requireOrgRole('ORG_ADMIN'),
  validateRequest({ params: memberIdParamsSchema }),
  controller.hardDelete
);

export default router;
