import { Request, Response, NextFunction } from 'express';
import { getSession, refreshSession } from '../utils/session';
import { clearSessionCookie } from '../utils/cookie';
import { prisma } from '../config/database';
import { createTenantPrisma } from '../config/tenantPrisma';
import { AppError } from './errorHandler';
import { getPermissionsForRole } from '../utils/permissions';
import type { AuthContext } from '../types';

/**
 * Authenticate middleware — resolves the session cookie into a full
 * AuthContext attached to `req.auth`.
 *
 * Flow:
 *  1. Read `sid` from HttpOnly cookie
 *  2. Look up session in Redis
 *  3. Load user from PostgreSQL, verify ACTIVE status
 *  4. If ORGANIZATION user, verify active membership + org status
 *  5. Attach AuthContext to request
 *  6. Slide the session TTL (fire-and-forget)
 *  5. Resolve granular permissions
 *  6. Attach AuthContext and TenantPrisma to request
 *  7. Slide the session TTL (fire-and-forget)
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const sessionId = req.cookies?.sid;

    if (!sessionId) {
      clearSessionCookie(res);
      throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
    }

    // 1. Redis session lookup
    const session = await getSession(sessionId);
    if (!session) {
      clearSessionCookie(res);
      throw new AppError(401, 'Session expired or invalid', 'SESSION_INVALID');
    }

    // 2. Verify user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, accountType: true, status: true },
    });

    if (!user) {
      clearSessionCookie(res);
      throw new AppError(401, 'User not found', 'USER_NOT_FOUND');
    }
    if (user.status !== 'ACTIVE') {
      clearSessionCookie(res);
      throw new AppError(
        403,
        `Account is ${user.status.toLowerCase().replace('_', ' ')}`,
        'ACCOUNT_NOT_ACTIVE'
      );
    }

    // 3. Build auth context
    // 3. Resolve role key and base permissions
    let roleKey: string = user.accountType;
    if (user.accountType === 'ORGANIZATION') {
      roleKey = session.membershipRole || 'ORG_RECRUITER';
    }

    const authContext: AuthContext = {
      userId: user.id,
      accountType: user.accountType,
      userStatus: user.status,
      organizationId: session.organizationId,
      membershipId: null,
      membershipRole: session.membershipRole,
      permissions: getPermissionsForRole(roleKey),
    };

    // 4. For org users, re-verify membership is still active
    if (user.accountType === 'ORGANIZATION' && !session.organizationId) throw new AppError(403, 'Organization membership required');
    if (session.organizationId) {
      const membership = await prisma.organizationMembership.findFirst({
        where: {
          userId: user.id,
          organizationId: session.organizationId,
          status: 'ACTIVE',
        },
        select: {
          id: true,
          role: true,
          organization: { select: { status: true } },
        },
      });

      if (!membership) {
        throw new AppError(
          403,
          'Organization membership is no longer active',
          'MEMBERSHIP_INACTIVE'
        );
      }
      if (membership.organization.status !== 'ACTIVE') {
        throw new AppError(
          403,
          'Organization is currently suspended',
          'ORG_NOT_ACTIVE'
        );
      }

      authContext.membershipId = membership.id;
      authContext.membershipRole = membership.role;
      authContext.permissions = getPermissionsForRole(membership.role);
    }

    req.auth = authContext;
    req.tenantPrisma = createTenantPrisma(authContext.organizationId, authContext.userId);

    // 5. Sliding session expiration (fire-and-forget)
    refreshSession(sessionId).catch(() => {});

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication — does not throw if no session is present.
 * Used for endpoints that behave differently for authenticated vs
 * unauthenticated users (e.g., invitation acceptance).
 */
export async function optionalAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const sessionId = req.cookies?.sid;
  if (!sessionId) {
    next();
    return;
  }

  try {
    await authenticate(req, res, (err) => {
      if (err) {
        // Auth failed — just continue without auth context
        next();
      } else {
        next();
      }
    });
  } catch {
    next();
  }
}
