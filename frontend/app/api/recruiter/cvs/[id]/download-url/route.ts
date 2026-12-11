import { authorize } from '@/lib/auth/authorize';
import { NextRequest, NextResponse } from 'next/server';
import { getCVByIdForOrg, logCVAccess } from '@/lib/repository';
import { createSignedDownloadUrl, isR2Configured } from '@/lib/storage/r2Storage';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { actor, denied } = await authorize(req, "recruiter");
  if (denied) return denied;
  const params = await context.params;
  try {
    // Platform admins bypass org scoping; recruiters are restricted to their org.
    const orgId = actor.role === 'platform_admin' ? null : (actor.companyId ?? null);
    const cv = await getCVByIdForOrg(params.id, orgId);
    if (!cv || cv.processing_status !== 'completed') {
      return NextResponse.json(
        { error: 'CV record not found' },
        { status: 404 }
      );
    }

    if (cv.has_cv === false || !cv.file_storage_path) {
      return NextResponse.json(
        { error: 'No CV file is attached to this candidate profile' },
        { status: 404 }
      );
    }

    // Record download event in audit logs
    await logCVAccess({
      cv_id: cv.id,
      user_id: actor.userId,
      company_id: actor.companyId || '',
      action: 'download',
    });

    // External URL profiles (not stored in R2)
    if (/^https?:\/\//i.test(cv.file_storage_path)) {
      return NextResponse.json({
        success: true,
        downloadUrl: cv.file_storage_path,
        fileName: cv.original_file_name,
        expiresInSeconds: 60,
      });
    }

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: 'Cloudflare R2 is not configured. Add R2 credentials in frontend/.env.local.' },
        { status: 503 }
      );
    }

    const fileName = cv.original_file_name || 'Resume.pdf';
    const signed = createSignedDownloadUrl(cv.file_storage_path, fileName, 60);

    return NextResponse.json({
      success: true,
      downloadUrl: signed.url,
      fileName,
      expiresInSeconds: 60,
      expiresAt: signed.expiresAt,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: 'Failed to generate download URL' },
      { status: 500 }
    );
  }
}
