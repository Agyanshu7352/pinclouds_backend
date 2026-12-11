import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getAccessLogs } from '@/lib/repository';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50));
    const logs = await getAccessLogs(limit);
    return NextResponse.json({ success: true, logs });
  } catch (error: any) {
    console.error('Error fetching audit logs:', error);
    return NextResponse.json(
      { error: 'Failed to load audit logs' },
      { status: 500 }
    );
  }
}
