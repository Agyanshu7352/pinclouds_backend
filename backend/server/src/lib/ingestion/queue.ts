import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { dbQuery } from '../db/postgres';
import { ingestSingleCvFile, type IngestSingleCvOutcome } from './cvIngestor';

export interface MulterFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface IngestionJob {
  batchId: string; totalFiles: number; processedCount: number; successCount: number;
  updatedExistingCount: number; duplicateCount: number; failedCount: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  currentFile?: string; results: IngestSingleCvOutcome[]; createdAt: string; updatedAt: string;
}

const ALLOWED_EXTS = new Set(['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg']);

export async function ingestUploadedFile(
  entry: MulterFile,
  source: 'admin_single' | 'admin_bulk',
  context?: { uploadedBy?: string; organizationId?: string }
): Promise<IngestSingleCvOutcome> {
  try {
    const ext = extname(entry.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) throw new Error(`File type not allowed: ${ext}`);
    if (entry.size > 10 * 1024 * 1024) throw new Error('File too large (max 10 MB)');
    return await ingestSingleCvFile({
      buffer: entry.buffer, fileName: entry.originalname, mimeType: entry.mimetype, source,
      uploadedBy: context?.uploadedBy, organizationId: context?.organizationId,
    });
  } catch (error) {
    const name = entry.originalname || 'Unknown file';
    console.error('[ingestUploadedFile] failed for', name, ':', error);
    const isSchemaErr = error && typeof error === 'object' && (error as any).code === '42703';
    return {
      fileName: name, status: 'failed',
      error: isSchemaErr
        ? `DB schema error — missing column: ${(error as any).message}. Run pending migrations.`
        : (error as any)?.message || 'Could not process or save this CV',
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
    `INSERT INTO public.import_jobs (id, source_type, original_filename, storage_path, status, total_rows, created_by_id, validation_summary)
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
  if ((job.status === 'queued' || job.status === 'processing') && Date.now() - Date.parse(job.updatedAt) > 30 * 60_000) {
    job.status = 'failed';
  }
  return job;
}

export async function processBatch(job: IngestionJob, files: MulterFile[], context?: { uploadedBy?: string; organizationId?: string }) {
  const deadline = Date.now() + 25_000;
  for (const file of files) {
    if (Date.now() > deadline) {
      job.status = 'failed'; job.updatedAt = new Date().toISOString();
      await dbQuery(
        `UPDATE public.import_jobs SET status = 'FAILED', validation_summary = $2::jsonb, completed_at = NOW() WHERE id = $1`,
        [job.batchId, JSON.stringify(job)]
      ).catch(() => {});
      return;
    }
    const outcome = await ingestUploadedFile(file, 'admin_bulk', context);
    job.results.push(outcome); job.processedCount++;
    if (outcome.status === 'duplicate') job.duplicateCount++;
    else if (outcome.status === 'failed') job.failedCount++;
    else job.successCount++;
    if (outcome.dedupAction === 'version_updated') job.updatedExistingCount++;
    const nextFile = files[job.processedCount];
    job.currentFile = nextFile?.originalname;
    job.status = job.processedCount === job.totalFiles ? 'completed' : 'processing';
    job.updatedAt = new Date().toISOString();
    await dbQuery(
      `UPDATE public.import_jobs SET status = $2::text, processed_rows = $3, successful_rows = $4,
       duplicate_rows = $5, failed_rows = $6, validation_summary = $7::jsonb,
       started_at = COALESCE(started_at, NOW()), completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() END
       WHERE id = $1`,
      [job.batchId, job.status.toUpperCase(), job.processedCount, job.successCount, job.duplicateCount, job.failedCount, JSON.stringify(job)]
    );
  }
}
