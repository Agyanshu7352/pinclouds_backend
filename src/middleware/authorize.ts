import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import type { AccountType, MembershipRole } from '../types';
import type { PermissionCode } from '../utils/permissions';

/** Require the user to have one of the specified account types. */
export function requireAccountType(...types: AccountType[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new AppError(401, 'Authentication required', 'UNAUTHENTICATED')
      );
    }
    if (!types.includes(req.auth.accountType)) {
      return next(new AppError(403, 'Insufficient permissions', 'FORBIDDEN'));
    }
    next();
  };
}

/** Require the user to have one of the specified membership roles. */
export function requireMembershipRole(...roles: MembershipRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new AppError(401, 'Authentication required', 'UNAUTHENTICATED')
      );
    }
    if (!req.auth.membershipRole || !roles.includes(req.auth.membershipRole)) {
      return next(new AppError(403, 'Insufficient permissions', 'FORBIDDEN'));
    }
    next();
  };
}

/** Require the user to possess specific granular permission(s). */
export function requirePermission(...requiredPermissions: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new AppError(401, 'Authentication required', 'UNAUTHENTICATED')
      );
    }

    const userPermissions = req.auth.permissions || [];
    const hasAll = requiredPermissions.every((p) => userPermissions.includes(p));

    if (!hasAll) {
      return next(
        new AppError(
          403,
          `Forbidden: Missing required permission(s) [${requiredPermissions.join(', ')}]`,
          'INSUFFICIENT_PERMISSIONS'
        )
      );
    }
    next();
  };
}

/**
 * Verify the authenticated user belongs to the organization identified
 * by `:id` (or `:orgId`) in the URL.
 */
export function requireOrgAccess(paramName: 'id' | 'orgId' = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new AppError(401, 'Authentication required', 'UNAUTHENTICATED')
      );
    }

    if (req.auth.accountType === 'PLATFORM_ADMIN') {
      return next();
    }

    const orgId = req.params[paramName] || req.params.id || req.params.orgId;
    if (!orgId) {
      return next(
        new AppError(400, 'Organization ID required', 'MISSING_ORG_ID')
      );
    }
    if (req.auth.organizationId !== orgId) {
      return next(
        new AppError(
          403,
          'Access denied to this organization',
          'ORG_ACCESS_DENIED'
        )
      );
    }
    next();
  };
}

/**
 * Combined guard: verify org access AND require a specific role within that org.
 */
export function requireOrgRole(...roles: MembershipRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(
        new AppError(401, 'Authentication required', 'UNAUTHENTICATED')
      );
    }

    if (req.auth.accountType === 'PLATFORM_ADMIN') {
      return next();
    }

    const orgId = req.params.id || req.params.orgId;
    if (!orgId || req.auth.organizationId !== orgId) {
      return next(
        new AppError(
          403,
          'Access denied to this organization',
          'ORG_ACCESS_DENIED'
        )
      );
    }
    if (!req.auth.membershipRole || !roles.includes(req.auth.membershipRole)) {
      return next(
        new AppError(
          403,
          `Requires ${roles.join(' or ')} role in this organization`,
          'INSUFFICIENT_ROLE'
        )
      );
    }
    next();
  };
}
