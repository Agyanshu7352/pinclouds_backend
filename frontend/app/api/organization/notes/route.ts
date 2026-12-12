import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getAllNotesForCompany, addRecruiterNote } from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';

export async function GET(req: NextRequest) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';
    const currentUserId = actor.userId || '';

    const { searchParams } = new URL(req.url);
    const authorId = searchParams.get('authorId') || undefined;
    const tag = searchParams.get('tag') || undefined;
    const search = searchParams.get('search') || undefined;
    const cvId = searchParams.get('cvId') || undefined;

    const notes = await getAllNotesForCompany(companyId, {
      authorId,
      tag,
      search,
      cvId,
    });

    return NextResponse.json({
      success: true,
      total: notes.length,
      currentUserId,
      notes,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error fetching organization notes:', error);
    return NextResponse.json(
      { error: 'Failed to fetch organization notes' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "organization");
  if (denied) return denied;
  try {
    const actor = await resolveRequestActor(req);
    const companyId = actor.companyId || '';
    const userId = actor.userId || '';
    const authorName = actor.displayName || 'Organization Admin';
    const authorEmail = actor.email || process.env.SUPPORT_EMAIL || 'admin@example.com';
    const authorRole = actor.membershipRole || 'ORG_ADMIN';

    const body = await readJson(req);
    const { cv_id, note_text, tags = [] } = body;
    if ((note_text !== undefined && (typeof note_text !== 'string' || !note_text.trim() || note_text.length > 10000)) ||
        (tags !== undefined && (!Array.isArray(tags) || tags.length > 25 || tags.some(t => typeof t !== 'string' || t.length > 80)))) {
      throw new InputError('Invalid note text or tags');
    }

    if (!cv_id || !note_text?.trim()) {
      return NextResponse.json(
        { error: 'Candidate ID (cv_id) and note text are required' },
        { status: 400 }
      );
    }

    const newNote = await addRecruiterNote({
      cv_id,
      company_id: companyId,
      author_user_id: userId,
      author_name: authorName,
      author_email: authorEmail,
      author_role: authorRole,
      note_text: note_text.trim(),
      tags: Array.isArray(tags) ? tags : [],
    });

    return NextResponse.json({
      success: true,
      note: newNote,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Error creating organization note:', error);
    return NextResponse.json(
      { error: 'Failed to create organization note' },
      { status: 500 }
    );
  }
}

