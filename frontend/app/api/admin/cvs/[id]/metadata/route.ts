import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { updateCVMetadata } from '@/lib/repository';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  const params = await context.params;
  try {
    const body = await readJson(req);
    
    // Admin correction can also resolve 'needs_review' to 'completed'
    const updates: any = {
      full_name: body.full_name,
      designation_original: body.designation_original,
      designation_normalized: body.designation_normalized,
      city: body.city,
      state_region: body.state_region,
      country: body.country,
      experience_years: body.experience_years ? parseFloat(body.experience_years) : null,
      skills: body.skills,
      current_company: body.current_company
    };

    if (body.processing_status) {
      updates.processing_status = body.processing_status;
    }

    const updated = await updateCVMetadata(params.id, updates);
    if (!updated) {
      return NextResponse.json({ error: 'CV record not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, cv: updated });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json({ error: 'Failed to update metadata' }, { status: 500 });
  }
}

