import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { updateRecruiterNote, deleteRecruiterNote } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';

    const body = await readJson(req);
    const { note_text, tags } = body;
    if ((note_text !== undefined && (typeof note_text !== 'string' || !note_text.trim() || note_text.length > 10000)) ||
        (tags !== undefined && (!Array.isArray(tags) || tags.length > 25 || tags.some(t => typeof t !== 'string' || t.length > 80)))) {
      throw new InputError('Invalid note text or tags');
    }

    const updated = await updateRecruiterNote(params.id, companyId, {
      note_text,
      tags,
    });

    if (!updated) {
      return NextResponse.json(
        { error: 'Note not found or permission denied' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      note: updated,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error updating note:', error);
    return NextResponse.json(
      { error: 'Failed to update note' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';

    const deleted = await deleteRecruiterNote(params.id, companyId);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Note not found or already deleted' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Note deleted successfully',
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error deleting note:', error);
    return NextResponse.json(
      { error: 'Failed to delete note' },
      { status: 500 }
    );
  }
}

