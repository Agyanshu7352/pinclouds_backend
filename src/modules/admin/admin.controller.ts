import { Request, Response, NextFunction } from 'express';
import * as adminService from './admin.service';
import { createAuditLog } from '../../utils/audit';

export const listUsers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filters = {
      page: Number(req.query.page),
      limit: Number(req.query.limit),
      status: req.query.status as any,
      accountType: req.query.accountType as any,
      search: req.query.search as string,
    };
    const result = await adminService.listUsers(filters);
    res.json(result);
  } catch (error) {
    next(error);
  }
};

export const getUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const user = await adminService.getUser(userId);
    res.json(user);
  } catch (error) {
    next(error);
  }
};

export const updateUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const { status } = req.body;
    const actorId = req.auth!.userId;

    const updatedUser = await adminService.updateUserStatus(userId, status, actorId);

    let action = 'ACCOUNT_UPDATED';
    if (status === 'SUSPENDED') action = 'ACCOUNT_SUSPENDED';
    else if (status === 'DISABLED') action = 'ACCOUNT_DISABLED';
    else if (status === 'ACTIVE') action = 'ACCOUNT_REACTIVATED';

    createAuditLog({
      actorId,
      actorType: 'PLATFORM_ADMIN',
      action,
      resourceType: 'USER',
      resourceId: userId,
      metadata: { newStatus: status },
      ipAddress: req.ip || '',
      userAgent: req.headers['user-agent'],
    });

    res.json(updatedUser);
  } catch (error) {
    next(error);
  }
};

export const listOrganizations = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filters = {
      page: Number(req.query.page),
      limit: Number(req.query.limit),
      status: req.query.status as any,
      search: req.query.search as string,
    };
    const result = await adminService.listOrganizations(filters);
    res.json(result);
  } catch (error) {
    next(error);
  }
};
