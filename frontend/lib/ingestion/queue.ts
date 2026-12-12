import { randomUUID } from 'node:crypto';
import { dbQuery } from '@/lib/db/postgres';
import { InputError, validateUpload } from '@/lib/auth/requestBody';
import { ingestSingleCvFile, type IngestSingleCvOutcome } from './cvIngestor';

export interface IngestionJob {
  batchId: string;
  totalFiles: number;
  processedCount: number;
  successCount: number;
  updatedExistingCount: number;
  duplicateCount: number;
  failedCount: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  currentFile?: string;
  results: IngestSingleCvOutcome[];
  createdAt: string;
  updatedAt: string;
}

export async function ingestUploadedFile(
  entry: FormDataEntryValue,
  source: 'admin_single' | 'admin_bulk',
  context?: { uploadedBy?: string; organizationId?: string }
): Promise<IngestSingleCvOutcome> {
  try {
    const file = await validateUpload(entry, ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg']);
    return await ingestSingleCvFile({
      buffer: Buffer.from(await file.arrayBuffer()), fileName: file.name, mimeType: file.type, source,
      uploadedBy: context?.uploadedBy, organizationId: context?.organizationId,
    });
  } catch (error) {
    const name = typeof entry === 'string' ? 'Invalid file' : entry.name;
    if (!(error instanceof InputError)) {
      console.error('[ingestUploadedFile] failed for', name, ':', error);
    }
    const isSchemaErr = error && typeof error === 'object' && (error as any).code === '42703';
    return {
      fileName: name,
      status: 'failed',
      error: error instanceof InputError
        ? error.message
        : isSchemaErr
          ? `DB schema error — missing column: ${(error as any).message}. Run pending migrations.`
          : 'Could not process or save this CV',
    };
  }
}

export async function registerBatchJob(totalFiles: number, userId: string): Promise<IngestionJob> {
  const now = new Date().toISOString();
  const job: IngestionJob = {
    batchId: randomUUID(), totalFiles, processedCount: 0, successCount: 0, updatedExistingCount: 0,
    duplicateCount: 0, failedCount: 0, status: 'queued', results: [], createdAt: now, updatedAt: now,
  };
  await dbQuery(
    `INSERT INTO public.import_jobs
       (id, source_type, original_filename, storage_path, status, total_rows, created_by_id, validation_summary)
     VALUES ($1, 'CV_UPLOAD', 'CV batch', '', 'QUEUED', $2, $3, $4::jsonb)`,
    [job.batchId, totalFiles, userId, JSON.stringify(job)]
  );
  return job;
}

export async function getBatchJob(batchId: string): Promise<IngestionJob | null> {
  const result = await dbQuery<{ validation_summary: IngestionJob }>(
    "SELECT validation_summary FROM public.import_jobs WHERE id = $1 AND source_type = 'CV_UPLOAD'", [batchId]
  );
  const job = result.rows[0]?.validation_summary;
  if (!job) return null;
  // A terminated worker cannot publish a final event. Let clients retry unfinished files.
  if ((job.status === 'queued' || job.status === 'processing') && Date.now() - Date.parse(job.updatedAt) > 30 * 60_000) {
    job.status = 'failed';
  }
  return job;
}

export async function processBatch(job: IngestionJob, files: FormDataEntryValue[]) {
  // Guard against the platform killing after() mid-flight (typically ~30 s).
  // Mark the job failed and persist before the axe falls.
  const deadline = Date.now() + 25_000;

  for (const file of files) {
    if (Date.now() > deadline) {
      job.status = 'failed';
      job.updatedAt = new Date().toISOString();
      await dbQuery(
        `UPDATE public.import_jobs SET status = 'FAILED', validation_summary = $2::jsonb, completed_at = NOW() WHERE id = $1`,
        [job.batchId, JSON.stringify(job)]
      ).catch(() => {});
      return;
    }
    const outcome = await ingestUploadedFile(file, 'admin_bulk');
    job.results.push(outcome);
    job.processedCount++;
    if (outcome.status === 'duplicate') job.duplicateCount++;
    else if (outcome.status === 'failed') job.failedCount++;
    else job.successCount++;
    if (outcome.dedupAction === 'version_updated') job.updatedExistingCount++;
    const nextFile = files[job.processedCount];
    job.currentFile = nextFile && typeof nextFile !== 'string' ? nextFile.name : undefined;
    job.status = job.processedCount === job.totalFiles ? 'completed' : 'processing';
    job.updatedAt = new Date().toISOString();
    await dbQuery(
      `UPDATE public.import_jobs SET status = $2::text, processed_rows = $3, successful_rows = $4,
       duplicate_rows = $5, failed_rows = $6, validation_summary = $7::jsonb,
       started_at = COALESCE(started_at, NOW()), completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() END
       WHERE id = $1`,
      [job.batchId, job.status.toUpperCase(), job.processedCount, job.successCount, job.duplicateCount,
        job.failedCount, JSON.stringify(job)]
    );
  }
}

