import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import { getCVById, updateCVMetadata } from '@/lib/repository';
import { extractMetadataHeuristically } from '@/lib/parser-engine';

export async function POST(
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

    // Re-extract from stored extracted_text or fallback
    const rawText = cv.extracted_text || `${cv.full_name} ${cv.designation_original} ${cv.skills.join(' ')}`;
    const metadata = extractMetadataHeuristically(rawText, cv.original_file_name);

    const updated = await updateCVMetadata(params.id, {
      full_name: metadata.full_name || cv.full_name,
      designation_original: metadata.designation_original || cv.designation_original,
      designation_normalized: metadata.designation_normalized || cv.designation_normalized,
      city: metadata.city || cv.city,
      experience_years: metadata.experience_years !== null ? metadata.experience_years : cv.experience_years,
      skills: Array.from(new Set([...cv.skills, ...metadata.skills])),
      processing_status: 'completed',
      processing_error_code: null,
      parser_confidence: metadata.confidence || cv.parser_confidence
    });

    return NextResponse.json({ success: true, cv: updated });
  } catch (error: any) {
    return NextResponse.json({ error: 'Retry failed' }, { status: 500 });
  }
}

