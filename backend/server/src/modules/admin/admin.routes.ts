import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountType } from '../../middleware/authorize';
import { validateRequest } from '../../middleware/validateRequest';
import * as adminController from './admin.controller';
import {
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamsSchema,
  listOrganizationsQuerySchema,
} from './admin.schema';

const router = Router();

router.use(authenticate);
router.use(requireAccountType('PLATFORM_ADMIN'));

router.get(
  '/users',
  validateRequest({ query: listUsersQuerySchema }),
  adminController.listUsers
);

router.get(
  '/users/:userId',
  validateRequest({ params: userIdParamsSchema }),
  adminController.getUser
);

router.patch(
  '/users/:userId',
  validateRequest({ params: userIdParamsSchema, body: updateUserSchema }),
  adminController.updateUser
);

import importRoutes from './import.routes';

router.get(
  '/organizations',
  validateRequest({ query: listOrganizationsQuerySchema }),
  adminController.listOrganizations
);

// Candidate bulk spreadsheet import (Excel / CSV)
router.use('/candidates/import', importRoutes);

export default router;
