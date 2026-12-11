import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import { createSession, destroySession, getSession, updateSession } from '../../utils/session';
import { setSessionCookie, clearSessionCookie } from '../../utils/cookie';
import { createAuditLog } from '../../utils/audit';
import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';

export const authController = {
  async signup(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await authService.signup(req.body);

      createAuditLog({
        actorId: result.userId,
        actorType: 'USER',
        action: 'USER_SIGNUP',
        resourceType: 'USER',
        resourceId: result.userId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.status(201).json({
        success: true,
        message: 'Signup successful. Please verify your email.',
        userId: result.userId,
      });
    } catch (error) {
      next(error);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, password } = req.body;
      const { user, membership } = await authService.login(email, password, req.body.secondFactor);

      const sessionId = await createSession({
        userId: user.id,
        accountType: user.accountType,
        organizationId: membership?.organizationId || null,
        membershipRole: membership?.role || null,
        ipAddress: req.ip || '',
        userAgent: (req.headers['user-agent'] as string) || '',
      });

      const role =
        user.accountType === 'PLATFORM_ADMIN'
          ? 'platform_admin'
          : membership?.role === 'ORG_ADMIN'
          ? 'company_admin'
          : membership?.role === 'ORG_RECRUITER'
          ? 'recruiter'
          : 'individual';

      setSessionCookie(res, sessionId);

      createAuditLog({
        actorId: user.id,
        actorType: user.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
        action: 'USER_LOGIN',
        resourceType: 'USER',
        resourceId: user.id,
        organizationId: membership?.organizationId || undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.json({
        success: true,
        user: {
          ...user,
          role,
        },
        membership,
      });
    } catch (error) {
      next(error);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const sessionId = req.cookies.sid;
      if (sessionId) {
        await destroySession(sessionId);
      }
      clearSessionCookie(res);

      if (req.auth) {
        createAuditLog({
          actorId: req.auth.userId,
          actorType: req.auth.accountType === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
          action: 'USER_LOGOUT',
          resourceType: 'USER',
          resourceId: req.auth.userId,
          organizationId: req.auth.organizationId || undefined,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] as string,
        });
      }

      res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
      next(error);
    }
  },

  async me(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.auth!.userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          accountType: true,
          memberships: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              role: true,
              organizationId: true,
              organization: {
                select: { id: true, name: true, slug: true, status: true },
              },
            },
          },
        },
      });

      if (!user) {
        throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
      }

      let activeOrg = null;
      if (req.auth?.organizationId) {
        const found = user.memberships.find(
          (m) => m.organizationId === req.auth!.organizationId
        );
        if (found) {
          activeOrg = found.organization;
        }
      }

      const role =
        user.accountType === 'PLATFORM_ADMIN'
          ? 'platform_admin'
          : req.auth!.membershipRole === 'ORG_ADMIN'
          ? 'company_admin'
          : req.auth!.membershipRole === 'ORG_RECRUITER'
          ? 'recruiter'
          : 'individual';

      res.json({
        success: true,
        authenticated: true,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          name: user.displayName,
          accountType: user.accountType,
          role,
          activeOrganization: activeOrg,
          memberships: user.memberships.map((m) => ({
            id: m.id,
            role: m.role,
            organizationId: m.organizationId,
            name: m.organization.name,
            slug: m.organization.slug,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  async switchOrganization(req: Request, res: Response, next: NextFunction) {
    try {
      const { organizationId } = req.body;
      const sid = req.cookies?.sid;
      if (!sid || !req.auth) {
        throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
      }

      const switched = await authService.switchOrganization(req.auth.userId, organizationId);

      await updateSession(sid, {
        organizationId: switched.organizationId,
        membershipRole: switched.membershipRole,
      });

      setSessionCookie(res, sid);

      createAuditLog({
        actorId: req.auth.userId,
        actorType: 'USER',
        action: 'ORGANIZATION_SWITCHED',
        resourceType: 'ORGANIZATION',
        resourceId: organizationId,
        organizationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.json({
        success: true,
        message: 'Switched organization context successfully',
        data: switched,
      });
    } catch (error) {
      next(error);
    }
  },

  async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.forgotPassword(req.body.email);
      res.json({ success: true, message: 'If that email exists, a password reset link has been sent.' });
    } catch (error) {
      next(error);
    }
  },

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { token, newPassword } = req.body;
      await authService.resetPassword(token, newPassword);
      res.json({ success: true, message: 'Password has been reset successfully.' });
    } catch (error) {
      next(error);
    }
  },

  async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = req.body;
      await authService.changePassword(req.auth!.userId, currentPassword, newPassword);
      res.json({ success: true, message: 'Password changed successfully.' });
    } catch (error) {
      next(error);
    }
  },

  async verifyEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const { token } = req.body;
      const { userId, accountType, alreadyVerified } = await authService.verifyEmail(token);

      createAuditLog({
        actorId: userId,
        actorType: 'USER',
        action: 'USER_VERIFY_EMAIL',
        resourceType: 'USER',
        resourceId: userId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] as string,
      });

      res.json({
        success: true,
        message: alreadyVerified ? 'Email is already verified.' : 'Email verified successfully.',
        alreadyVerified: Boolean(alreadyVerified),
      });
    } catch (error) {
      next(error);
    }
  },

  async resendVerification(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.resendVerification(req.body.email);
      res.json({ success: true, message: 'If that email exists and is unverified, a new link has been sent.' });
    } catch (error) {
      next(error);
    }
  },
};
