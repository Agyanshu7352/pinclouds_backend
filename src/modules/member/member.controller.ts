import type { Request, Response, NextFunction } from 'express';
import * as memberService from './member.service';
import { createAuditLog } from '../../utils/audit';

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { status } = req.query;

    const members = await memberService.listMembers(orgId, status as string);

    createAuditLog({
      actorId: req.auth!.userId,
      actorType: 'USER',
      action: 'MEMBER_LISTED',
      resourceType: 'ORGANIZATION',
      resourceId: orgId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json(members);
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { memberId } = req.params;
    const data = req.body;
    const actorId = req.auth!.userId;

    const updatedMember = await memberService.updateMember(orgId, memberId, actorId, data);

    createAuditLog({
      actorId: actorId,
      actorType: 'USER',
      action: 'MEMBER_UPDATED',
      resourceType: 'USER',
      resourceId: updatedMember.userId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json(updatedMember);
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { memberId } = req.params;
    const actorId = req.auth!.userId;

    const removedMember = await memberService.removeMember(orgId, memberId, actorId);

    createAuditLog({
      actorId: actorId,
      actorType: 'USER',
      action: 'MEMBER_REMOVED',
      resourceType: 'USER',
      resourceId: removedMember.userId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({ message: 'Member successfully removed' });
  } catch (error) {
    next(error);
  }
}

export async function hardDelete(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { memberId } = req.params;
    const actorId = req.auth!.userId;

    const result = await memberService.hardDeleteMember(orgId, memberId, actorId);

    createAuditLog({
      actorId: actorId,
      actorType: 'USER',
      action: 'MEMBER_HARD_DELETED',
      resourceType: 'USER',
      resourceId: result.userId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({ message: 'Member permanently deleted', userId: result.userId, email: result.email });
  } catch (error) {
    next(error);
  }
}
