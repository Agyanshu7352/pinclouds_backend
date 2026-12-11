// ============================================================================
// Pinclouds — Granular Permission Engine & RBAC Registry
// ============================================================================

export type PermissionCode =
  | 'org:read'
  | 'org:update'
  | 'member:list'
  | 'member:invite'
  | 'member:update'
  | 'member:remove'
  | 'candidate:search'
  | 'candidate:view'
  | 'candidate:download'
  | 'candidate:contact'
  | 'note:create'
  | 'note:read'
  | 'note:delete'
  | 'list:manage'
  | 'audit:read'
  | 'admin:platform';

export const ROLE_PERMISSIONS: Record<string, PermissionCode[]> = {
  PLATFORM_ADMIN: [
    'candidate:search',
    'candidate:view',
    'candidate:download',
    'admin:platform',
  ],
  ORG_ADMIN: [
    'org:read',
    'org:update',
    'member:list',
    'member:invite',
    'member:update',
    'member:remove',
    'candidate:search',
    'candidate:view',
    'candidate:download',
    'candidate:contact',
    'note:create',
    'note:read',
    'note:delete',
    'list:manage',
    'audit:read',
  ],
  ORG_RECRUITER: [
    'org:read',
    'member:list',
    'candidate:search',
    'candidate:view',
    'candidate:download',
    'candidate:contact',
    'note:create',
    'note:read',
    'note:delete',
    'list:manage',
  ],
  INDIVIDUAL: [
    'candidate:search',
    'candidate:view',
    'candidate:download',
    'candidate:contact',
    'note:create',
    'note:read',
    'note:delete',
    'list:manage',
  ],
};

/** Get list of permission codes assigned to a role / account context */
export function getPermissionsForRole(roleKey: string | null | undefined): PermissionCode[] {
  if (!roleKey) return [];
  return ROLE_PERMISSIONS[roleKey] || [];
}

/** Check if a given role possesses a specific permission */
export function hasPermission(
  roleKey: string | null | undefined,
  permission: PermissionCode
): boolean {
  if (!roleKey) return false;
  const perms = ROLE_PERMISSIONS[roleKey];
  return perms ? perms.includes(permission) : false;
}

/** Check if a given role possesses all required permissions */
export function hasAllPermissions(
  roleKey: string | null | undefined,
  permissions: PermissionCode[]
): boolean {
  if (!roleKey) return false;
  const perms = ROLE_PERMISSIONS[roleKey];
  if (!perms) return false;
  return permissions.every((p) => perms.includes(p));
}

/** Check if a given role possesses at least one of the permissions */
export function hasAnyPermission(
  roleKey: string | null | undefined,
  permissions: PermissionCode[]
): boolean {
  if (!roleKey) return false;
  const perms = ROLE_PERMISSIONS[roleKey];
  if (!perms) return false;
  return permissions.some((p) => perms.includes(p));
}

