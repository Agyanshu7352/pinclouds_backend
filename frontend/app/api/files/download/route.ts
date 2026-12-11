import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import {
  getFromStorage,
  isR2Configured,
  verifySignedDownloadToken,
} from '@/lib/storage/r2Storage';

export async function GET(req: NextRequest) {
  // Require an authenticated session in addition to the HMAC token check below.
  // The signed URL is only issued to authenticated recruiters; requiring a session here
  // ensures a leaked/intercepted URL cannot be used without also having a valid session.
  const denied = await guardRoute(req, "recruiter");
  if (denied) return denied;
  try {
    const { searchParams } = new URL(req.url);
    const storagePath = searchParams.get('path') || '';
    const fileName = searchParams.get('name') || 'Resume.pdf';
    const exp = searchParams.get('exp');
    const sig = searchParams.get('sig');

    if (!storagePath) {
      return NextResponse.json(
        { error: 'Missing object storage path' },
        { status: 400 }
      );
    }

    if (!verifySignedDownloadToken(storagePath, fileName, exp, sig)) {
      return NextResponse.json(
        { error: 'Invalid or expired download link. Please request a fresh download.' },
        { status: 403 }
      );
    }

    if (!isR2Configured()) {
      return NextResponse.json(
        { error: 'Cloudflare R2 object storage is not configured.' },
        { status: 503 }
      );
    }

    const { buffer, contentType } = await getFromStorage(storagePath);
    const safeDownloadName = fileName.replace(/["\r\n]/g, '_');

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': contentType || 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (error: any) {
    const status = error?.message?.includes('not found') ? 404 : 500;
    return NextResponse.json(
      { error: 'Failed to stream CV from Cloudflare R2' },
      { status }
    );
  }
}
