import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { logCVAccess } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);

    await logCVAccess({
      cv_id: params.id,
      user_id: actor.userId || '',
      company_id: actor.companyId || '',
      action: 'view'
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: 'Log failed' }, { status: 500 });
  }
}

