import type { NextRequest } from 'next/server';

export interface ResolvedActor {
  userId: string;
  companyId?: string;
  email: string;
  displayName?: string;
  role: 'platform_admin' | 'company_admin' | 'recruiter' | 'individual';
  membershipRole?: 'ORG_ADMIN' | 'ORG_RECRUITER';
}

export function isUuid(value?: string | null): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

const verified = new WeakMap<NextRequest, ResolvedActor>();
export async function lookupActor(req: NextRequest): Promise<ResolvedActor | null> {
  const known = verified.get(req);
  if (known) return known;
  const sid = req.cookies.get('sid')?.value;
  if (!sid || !/^[a-zA-Z0-9_-]{32,128}$/.test(sid)) return null;
  const url = new URL('/api/auth/me', process.env.BACKEND_API_URL);
  const res = await fetch(url, {
    headers: { cookie: 'sid=' + sid }, cache: 'no-store',
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error('Session service unavailable');
  const { authenticated, user } = await res.json();
  if (!authenticated || !isUuid(user?.id) || !['platform_admin','company_admin','recruiter','individual'].includes(user.role)) return null;
  const org = user.activeOrganization;
  const membership = user.memberships?.find((m: { organizationId: string }) => m.organizationId === org?.id);
  const actor: ResolvedActor = {
    userId: user.id, role: user.role, email: user.email, displayName: user.displayName,
    companyId: org?.status === 'ACTIVE' && isUuid(org.id) && membership ? org.id : undefined,
    membershipRole: membership?.role,
  };
  verified.set(req, actor);
  return actor;
}

export async function resolveRequestActor(req: NextRequest): Promise<ResolvedActor> {
  const actor = await lookupActor(req);
  if (!actor) throw new Error('Authentication required');
  return actor;
}

