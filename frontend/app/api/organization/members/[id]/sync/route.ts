import { InputError, readJson } from '@/lib/auth/requestBody';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';
import { guardRoute } from '@/lib/auth/routeGuard';
/**
 * Server-side proxy route for org member backend sync actions.
 * Forwards the session cookie to the backend so authenticated calls work.
 *
 * POST /api/organization/members/[id]/sync
 *   body: { action: 'suspend' | 'activate' | 'hard-delete', orgId: string, backendMemberId?: string, memberEmail?: string }
 *
 * This route:
 *   1. Looks up the backend membership ID by email (GET /api/organizations/:orgId/members)
 *   2. Calls the appropriate backend endpoint with the forwarded session cookie
 */
import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_API_URL;

function forwardCookies(req: NextRequest): string {
  return 'sid=' + encodeURIComponent(req.cookies.get('sid')?.value || '');
}

async function findBackendMemberId(
  orgId: string,
  email: string,
  cookieHeader: string
): Promise<string | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/organizations/${orgId}/members`, {
      headers: { cookie: cookieHeader }, redirect: 'error', cache: 'no-store',
    });
    if (!res.ok) return null;
    const members: Array<{ id: string; email: string }> = await res.json();
    const match = members.find(
      (m) => m.email?.toLowerCase() === email.toLowerCase()
    );
    return match?.id || null;
  } catch {
    return null;
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  const params = await context.params;
  try {
    const body = await readJson(req);
    const { action, orgId, memberEmail } = body as {
      action: 'suspend' | 'activate' | 'hard-delete';
      orgId: string;
      memberEmail?: string;
    };

    const actor = await resolveRequestActor(req);
    if (orgId !== actor.companyId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (!orgId || !action) {
      return NextResponse.json({ error: 'orgId and action are required' }, { status: 400 });
    }

    const cookieHeader = forwardCookies(req);

    // 1. Find the backend membership ID by email
    if (!memberEmail) {
      return NextResponse.json({ error: 'memberEmail is required for backend sync' }, { status: 400 });
    }

    const backendMemberId = await findBackendMemberId(orgId, memberEmail, cookieHeader);

    if (!backendMemberId) {
      // Member may not be in backend DB yet (e.g. hasn't accepted invite), treat as non-fatal
      return NextResponse.json({
        success: true,
        synced: false,
        note: 'Member not found in backend (may not have accepted invite yet)',
      });
    }

    // 2. Call backend based on action
    let backendRes: Response;

    if (action === 'suspend') {
      backendRes = await fetch(
        `${BACKEND_URL}/api/organizations/${orgId}/members/${backendMemberId}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            cookie: cookieHeader,
          },
          body: JSON.stringify({ status: 'SUSPENDED' }),
        }
      );
    } else if (action === 'activate') {
      backendRes = await fetch(
        `${BACKEND_URL}/api/organizations/${orgId}/members/${backendMemberId}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            cookie: cookieHeader,
          },
          body: JSON.stringify({ status: 'ACTIVE' }),
        }
      );
    } else if (action === 'hard-delete') {
      backendRes = await fetch(
        `${BACKEND_URL}/api/organizations/${orgId}/members/${backendMemberId}/hard`,
        {
          method: 'DELETE',
          headers: { cookie: cookieHeader },
        }
      );
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const backendData = await backendRes.json().catch(() => ({}));

    if (!backendRes.ok) {
      // Return the backend error but don't crash — frontend can still update local state
      return NextResponse.json(
        { success: false, synced: false, backendError: backendData?.error || 'Backend sync failed' },
        { status: backendRes.status }
      );
    }

    return NextResponse.json({ success: true, synced: true, data: backendData });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Member sync error:', error);
    return NextResponse.json(
      { error: 'Member sync failed' },
      { status: 500 }
    );
  }
}

