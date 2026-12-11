import { InputError, readForm } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { after, NextRequest, NextResponse } from 'next/server';
import { registerBatchJob, processBatch, ingestUploadedFile } from '@/lib/ingestion/queue';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';
import type { IngestSingleCvOutcome } from '@/lib/ingestion/cvIngestor';
import { dbQuery } from '@/lib/db/postgres';

async function writeAuditLog(actorId: string, action: string, metadata: Record<string, unknown>) {
  await dbQuery(
    `INSERT INTO public.audit_logs (id, actor_id, actor_type, action, resource_type, metadata)
     VALUES (gen_random_uuid(), $1, 'USER', $2, 'CV_BATCH', $3::jsonb)`,
    [actorId, action, JSON.stringify(metadata)]
  ).catch(() => {});
}

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  try {
    const formData = await readForm(req, 64 * 1024 * 1024);
    const files = formData.getAll('files');
    const isAsync = req.nextUrl.searchParams.get('async') === 'true' || files.length > 5;

    if (!files || files.length === 0) {
      return NextResponse.json(
        { error: 'No files provided.' },
        { status: 400 }
      );
    }

    if (files.length > 100) {
      return NextResponse.json(
        { error: 'Batch limit exceeded. Maximum 100 files allowed per batch.' },
        { status: 400 }
      );
    }

    if (isAsync) {
      const actor = await resolveRequestActor(req);
      const job = await registerBatchJob(files.length, actor.userId);
      const batchId = job.batchId;
      void writeAuditLog(actor.userId, 'CV_BATCH_QUEUED', { batchId, totalFiles: files.length });
      after(() => processBatch(job, files));
      return NextResponse.json(
        {
          success: true,
          status: 'queued',
          batchId,
          totalSubmitted: files.length,
          message: 'Files successfully accepted for asynchronous background ingestion.',
          progressEndpoint: `/api/admin/ingestion/progress/${batchId}`,
        },
        { status: 202 }
      );
    }

    // 2. Synchronous Mode (with full Supabase SHA-256 + identity deduplication & CV versioning)
    const results: IngestSingleCvOutcome[] = [];
    const source = files.length > 1 || req.nextUrl.searchParams.get('bulk') === 'true' ? 'admin_bulk' : 'admin_single';
    const actor = await resolveRequestActor(req);
    const ingestCtx = { uploadedBy: actor.userId, organizationId: actor.companyId };

    for (const file of files) {
      results.push(await ingestUploadedFile(file, source, ingestCtx));
    }

    void writeAuditLog(actor.userId, 'CV_BATCH_COMPLETED', {
      totalFiles: files.length,
      processed: results.filter((r) => r.status === 'completed').length,
      failed: results.filter((r) => r.status === 'failed').length,
      duplicates: results.filter((r) => r.status === 'duplicate').length,
    });

    return NextResponse.json({
      success: true,
      totalSubmitted: files.length,
      processed: results.filter((r) => r.status === 'completed').length,
      updatedExisting: results.filter((r) => r.dedupAction === 'version_updated').length,
      needsReview: results.filter((r) => r.status === 'needs_review').length,
      duplicates: results.filter((r) => r.status === 'duplicate').length,
      failed: results.filter((r) => r.status === 'failed').length,
      results,
    });
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    return NextResponse.json(
      { error: 'Batch upload failed' },
      { status: 500 }
    );
  }
}
