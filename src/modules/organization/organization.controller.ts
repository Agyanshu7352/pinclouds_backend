import { Request, Response, NextFunction } from 'express';
import * as organizationService from './organization.service';
import { createAuditLog } from '../../utils/audit';

export const get = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    
    const org = await organizationService.getOrganization(id);
    
    createAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'ORGANIZATION_GET',
      resourceType: 'ORGANIZATION',
      resourceId: id,
      organizationId: id,
      ipAddress: req.ip || '',
      userAgent: req.headers['user-agent']
    });

    res.status(200).json({ data: org });
  } catch (error) {
    next(error);
  }
};

export const update = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    
    const org = await organizationService.updateOrganization(id, updateData);
    
    createAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'ORGANIZATION_UPDATE',
      resourceType: 'ORGANIZATION',
      resourceId: id,
      organizationId: id,
      metadata: updateData,
      ipAddress: req.ip || '',
      userAgent: req.headers['user-agent']
    });

    res.status(200).json({ data: org });
  } catch (error) {
    next(error);
  }
};
