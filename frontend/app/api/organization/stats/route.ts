import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getOrganizationDashboardMetrics } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export const dynamic = 'force-dynamic';


export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  try {
    const actor = await resolveRequestActor(req);
    const metrics = await getOrganizationDashboardMetrics(
      actor.companyId || '',
      actor.userId
    );

    return NextResponse.json({
      success: true,
      metrics,
    });
  } catch (error: any) {
    console.error('Error fetching organization metrics:', error);
    return NextResponse.json(
      { error: 'Failed to fetch metrics' },
      { status: 500 }
    );
  }
}

