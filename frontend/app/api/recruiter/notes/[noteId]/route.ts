import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { deleteRecruiterNote } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ noteId: string }> }
) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const success = await deleteRecruiterNote(params.noteId, actor.companyId || '', actor.userId);
    if (!success) {
      return NextResponse.json({ error: 'Note not found or unauthorized' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Note deleted' });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to delete note' }, { status: 500 });
  }
}

