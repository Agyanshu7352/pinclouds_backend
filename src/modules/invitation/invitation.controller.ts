import { Request, Response, NextFunction } from 'express';
import * as invitationService from './invitation.service';
import { createAuditLog } from '../../utils/audit';
import { createSession } from '../../utils/session';
import { setSessionCookie } from '../../utils/cookie';

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const inviterId = req.auth!.userId;
    const { email, role } = req.body;

    const invitation = await invitationService.createInvitation(orgId, inviterId, email, role);

    createAuditLog({
      actorId: inviterId,
      actorType: 'USER',
      action: 'INVITATION_CREATED',
      resourceType: 'INVITATION',
      resourceId: invitation.id,
      organizationId: orgId,
      metadata: { email, role },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json(invitation);
  } catch (error) {
    next(error);
  }
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const invitations = await invitationService.listInvitations(orgId);
    res.json(invitations);
  } catch (error) {
    next(error);
  }
}

export async function revoke(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { invitationId } = req.params;
    const actorId = req.auth!.userId;

    const revoked = await invitationService.revokeInvitation(orgId, invitationId, actorId);

    createAuditLog({
      actorId,
      actorType: 'USER',
      action: 'INVITATION_REVOKED',
      resourceType: 'INVITATION',
      resourceId: invitationId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json(revoked);
  } catch (error) {
    next(error);
  }
}

export async function resend(req: Request, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id;
    const { invitationId } = req.params;
    const actorId = req.auth!.userId;

    const resent = await invitationService.resendInvitation(orgId, invitationId, actorId);

    createAuditLog({
      actorId,
      actorType: 'USER',
      action: 'INVITATION_RESENT',
      resourceType: 'INVITATION',
      resourceId: invitationId,
      organizationId: orgId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json(resent);
  } catch (error) {
    next(error);
  }
}

export async function getDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const { token } = req.params;
    const details = await invitationService.getInvitationDetails(token);
    res.json(details);
  } catch (error) {
    next(error);
  }
}

export async function accept(req: Request, res: Response, next: NextFunction) {

  try {
    const { token } = req.params;
    const authenticatedUserId = req.auth?.userId;
    const { password, displayName } = req.body;

    const result = await invitationService.acceptInvitation(token, authenticatedUserId, { password, displayName });

    if (result) {
      createAuditLog({
        actorId: result.userId,
        actorType: 'USER',
        action: 'INVITATION_ACCEPTED',
        resourceType: 'ORGANIZATION',
        resourceId: result.organizationId,
        organizationId: result.organizationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      // If user was ALREADY logged in when accepting, keep their active session
      if (authenticatedUserId) {
        const sessionId = await createSession({
          userId: result.userId,
          accountType: result.accountType as any,
          organizationId: result.organizationId,
          membershipRole: result.membershipRole,
          ipAddress: req.ip || '',
          userAgent: (req.headers['user-agent'] as string) || '',
        });
        setSessionCookie(res, sessionId);

        return res.status(200).json({
          message: 'Invitation accepted successfully',
          requiresLogin: false,
          user: result,
        });
      }

      // If NEW user setting their password:
      // Clear any stale cookies and require a clean login so AuthProvider and Navbar stay 100% in sync
      res.clearCookie('sid');
      res.clearCookie('user_role');
      res.clearCookie('pinclouds_user');

      return res.status(200).json({
        success: true,
        message: 'Password set successfully. Please sign in with your credentials.',
        requiresLogin: true,
        user: result,
      });
    } else {
      return res.status(400).json({ message: 'Failed to accept invitation' });
    }
  } catch (error) {
    return next(error);
  }
}

