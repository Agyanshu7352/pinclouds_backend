import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getCVById, deleteCV } from '@/lib/repository';
import { deleteFromStorage } from '@/lib/storage/r2Storage';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  const params = await context.params;
  try {
    const cv = await getCVById(params.id);
    if (!cv) {
      return NextResponse.json({ error: 'CV record not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, cv });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to fetch CV' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  const params = await context.params;
  try {
    const { searchParams } = new URL(req.url);
    const isHard = searchParams.get('hard') === 'true';
    const existing = await getCVById(params.id);

    const success = await deleteCV(params.id);
    if (!success) {
      return NextResponse.json({ error: 'CV record not found or already deleted' }, { status: 404 });
    }

    if (isHard && existing?.file_storage_path) {
      await deleteFromStorage(existing.file_storage_path).catch((err) => {
        console.warn('Failed to delete CV object from R2:', err);
      });
    }

    return NextResponse.json({ success: true, message: 'CV record deleted successfully' });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to delete CV' }, { status: 500 });
  }
}

