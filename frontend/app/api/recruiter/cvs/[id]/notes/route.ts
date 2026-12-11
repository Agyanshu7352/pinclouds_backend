import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getNotesForCV, addRecruiterNote } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    const actor = await resolveRequestActor(req);
    const notes = await getNotesForCV(params.id, actor.companyId || '', actor.userId);
    return NextResponse.json({ success: true, notes });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json({ error: 'Failed to fetch notes' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    const { note_text, tags } = await readJson(req);
    if ((note_text !== undefined && (typeof note_text !== 'string' || !note_text.trim() || note_text.length > 10000)) ||
        (tags !== undefined && (!Array.isArray(tags) || tags.length > 25 || tags.some(t => typeof t !== 'string' || t.length > 80)))) {
      throw new InputError('Invalid note text or tags');
    }

    if (!note_text || !note_text.trim()) {
      return NextResponse.json({ error: 'Note text cannot be empty.' }, { status: 400 });
    }

    const actor = await resolveRequestActor(req);

    const newNote = await addRecruiterNote({
      cv_id: params.id,
      author_user_id: actor.userId || '',
      company_id: actor.companyId || '',
      author_name: actor.displayName || 'Lead Recruiter',
      note_text: note_text.trim(),
      tags: tags || []
    });

    return NextResponse.json({ success: true, note: newNote });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json({ error: 'Failed to add note' }, { status: 500 });
  }
}

