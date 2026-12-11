import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { checkR2Connection, getR2ConfigSummary } from '@/lib/storage/r2Storage';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  const summary = getR2ConfigSummary();
  const connection = await checkR2Connection();

  return NextResponse.json(
    {
      provider: 'cloudflare-r2',
      ...summary,
      connected: connection.ok,
      ...(connection.error ? { error: connection.error } : {}),
    },
    { status: connection.ok ? 200 : 503 }
  );
}
