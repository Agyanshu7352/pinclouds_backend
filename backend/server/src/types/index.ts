// ---------------------------------------------------------------------------
// Shared types — independent of @prisma/client so they work before
// `prisma generate` is run. Values match the Prisma enum strings exactly.
// ---------------------------------------------------------------------------

import type { PermissionCode } from '../utils/permissions';

export type AccountType = 'PLATFORM_ADMIN' | 'INDIVIDUAL' | 'ORGANIZATION';
export type UserStatus =
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISABLED';
export type OrgStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
export type MembershipRole = 'ORG_ADMIN' | 'ORG_RECRUITER';
export type MembershipStatus = 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REMOVED';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
export type NoteVisibility = 'TEAM' | 'PRIVATE';

/** Attached to `req.auth` by the authenticate middleware. */
export interface AuthContext {
  userId: string;
  accountType: AccountType;
  userStatus: UserStatus;
  organizationId: string | null;
  membershipId: string | null;
  membershipRole: MembershipRole | null;
  permissions: PermissionCode[];
}

/** Stored in Redis under `session:{id}`. */
export interface SessionData {
  userId: string;
  accountType: AccountType;
  organizationId: string | null;
  membershipRole: MembershipRole | null;
  permissions?: PermissionCode[];
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
}
