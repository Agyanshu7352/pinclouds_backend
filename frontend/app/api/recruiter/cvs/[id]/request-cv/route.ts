import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { requestCv } from '@/lib/repository';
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
    const linkData = await requestCv(params.id, actor.userId, actor.companyId);
    return NextResponse.json({
      ...linkData,
      uploadToken: linkData.token,
    });
  } catch (error: any) {
    const status =
      error?.statusCode === 404
        ? 404
        : error?.statusCode === 400
        ? 400
        : 500;
    return NextResponse.json(
      { error: 'Failed to generate CV request link' },
      { status }
    );
  }
}
