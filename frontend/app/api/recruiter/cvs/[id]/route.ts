import { authorize } from '@/lib/auth/authorize';
import { NextRequest, NextResponse } from 'next/server';
import { getCVByIdForOrg, logCVAccess } from '@/lib/repository';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    // Platform admins bypass org scoping; recruiters are restricted to their org.
    const orgId = actor.role === 'platform_admin' ? null : (actor.companyId ?? null);
    const cv = await getCVByIdForOrg(params.id, orgId);
    if (!cv || cv.processing_status !== 'completed') {
      return NextResponse.json({ error: 'CV record not found or inaccessible' }, { status: 404 });
    }

    void logCVAccess({
      cv_id: cv.id,
      user_id: actor.userId,
      company_id: actor.companyId || '',
      action: 'view'
    });

    return NextResponse.json({ success: true, cv });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to fetch CV' }, { status: 500 });
  }
}
