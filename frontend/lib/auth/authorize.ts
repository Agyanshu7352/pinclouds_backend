import { NextRequest, NextResponse } from 'next/server';
import { guardRoute } from './routeGuard';
import { resolveRequestActor, ResolvedActor } from './sessionResolver';

type Access = 'admin' | 'organization' | 'recruiter' | 'public' | 'files';

type AuthorizeResult =
  | { actor: ResolvedActor; denied: null }
  | { actor: null; denied: NextResponse };

/**
 * Combines guardRoute + resolveRequestActor in one call.
 * Uses the WeakMap session cache in sessionResolver so there is no second
 * round-trip to the auth service.
 *
 * Usage:
 *   const { actor, denied } = await authorize(req, "recruiter");
 *   if (denied) return denied;
 */
export async function authorize(req: NextRequest, access: Access): Promise<AuthorizeResult> {
  const denied = await guardRoute(req, access);
  if (denied) return { actor: null, denied };
  try {
    const actor = await resolveRequestActor(req);
    return { actor, denied: null };
  } catch {
    return {
      actor: null,
      denied: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }
}
