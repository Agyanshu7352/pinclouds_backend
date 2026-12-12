// ============================================================================
// Pinclouds — CV & Ingestion Express Controller
// ============================================================================

import { Request, Response, NextFunction } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../middleware/errorHandler';
import { dbQuery, withIngestionTransaction } from '../../lib/db/postgres';
import { adminCvCounts, adminCvPage } from '../../lib/db/adminCvs';
import { cachedSearch } from '../../lib/cache/searchCache';
import { isUuid } from '../../lib/utils';
import {
  getCVs,
  getCVById,
  getCVByIdForOrg,
  logCVAccess,
  createCV,
  enrichExistingCandidateBlankFields,
  recordImportJobSummary,
  getCvRequestByToken,
  saveRequestedCv,
  EnrichedCandidateData,
} from '../../lib/repository';
import {
  createSignedDownloadUrl,
  isR2Configured,
  getFromStorage,
  verifySignedDownloadToken,
  uploadToStorage,
  deleteFromStorage,
} from '../../lib/storage/r2Storage';
import { generateGroqCompletion } from '../../lib/ai/groqClient';
import { readCvDocument } from '../../lib/ingestion/readCvDocument';
import { extractMetadataHeuristically } from '../../lib/parser-engine';
import { extractSkillsFromText } from '../../lib/ingestion/cvExtractor';
import { compareCVWithJD } from '../../lib/parser-engine';
import {
  registerBatchJob,
  processBatch,
  ingestUploadedFile,
  MulterFile,
} from '../../lib/ingestion/queue';
import { groupRows } from '../../lib/ingestion/spreadsheetBatches';
import {
  autoMapSpreadsheetHeaders,
  buildMappedSpreadsheetRecords,
  cleanCandidateName,
  parseExperienceYears,
  parseSpreadsheetFile,
} from '../../lib/ingestion/spreadsheetParser';
import {
  normalizeEmail,
  normalizeLinkedInSlug,
  normalizePhone,
} from '../../lib/identity/normalizer';
import type { CVRecord } from '../../lib/types/cv';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isPlatformAdmin(req: Request): boolean {
  return req.auth?.accountType === 'PLATFORM_ADMIN';
}

function getOrgId(req: Request): string | null {
  if (isPlatformAdmin(req)) return null;
  return req.auth?.organizationId ?? null;
}

async function writeAuditLog(actorId: string, action: string, metadata: Record<string, unknown>) {
  await dbQuery(
    `INSERT INTO public.audit_logs (id, actor_id, actor_type, action, resource_type, metadata)
     VALUES (gen_random_uuid(), $1, 'USER', $2, 'CV_BATCH', $3::jsonb)`,
    [actorId, action, JSON.stringify(metadata)]
  ).catch(() => {});
}

// ---------------------------------------------------------------------------
// Admin CV listing
// ---------------------------------------------------------------------------

export const listAdminCvs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = req.query;
    const limit = Math.min(100, Math.max(1, parseInt(String(q.limit || '20'), 10) || 20));
    const filters = {
      query: String(q.search || q.query || '').trim(),
      status: String(q.status || '').trim(),
      city: String(q.city || '').trim(),
      designation: String(q.designation || '').trim(),
      cvStatus: String(q.cvStatus || '').trim(),
      limit,
      cursorDate: String(q.cursorDate || '').trim(),
      cursorId: String(q.cursorId || '').trim(),
    };

    const cacheKey = `admin-cvs-${JSON.stringify(filters)}`;
    const { value } = await cachedSearch(cacheKey, filters, async () => {
      const [rows, counts] = await Promise.all([adminCvPage(filters), adminCvCounts()]);
      return { success: true, cvs: rows, counts };
    });

    res.json(value);
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Admin CV batch upload
// ---------------------------------------------------------------------------

export const uploadCvBatch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const files: MulterFile[] = req.files as MulterFile[] || [];
    if (!files.length) throw new AppError(400, 'No files provided.');
    if (files.length > 100) throw new AppError(400, 'Batch limit exceeded. Maximum 100 files allowed per batch.');

    const actorId = req.auth!.userId;
    const companyId = req.auth!.organizationId ?? undefined;
    const isAsync = String(req.query.async) === 'true' || files.length > 5;

    if (isAsync) {
      const job = await registerBatchJob(files.length, actorId);
      void writeAuditLog(actorId, 'CV_BATCH_QUEUED', { batchId: job.batchId, totalFiles: files.length });
      void processBatch(job, files);
      return res.status(202).json({
        success: true,
        status: 'queued',
        batchId: job.batchId,
        totalSubmitted: files.length,
        message: 'Files successfully accepted for asynchronous background ingestion.',
        progressEndpoint: `/api/admin/ingestion/progress/${job.batchId}`,
      });
    }

    const source = files.length > 1 || String(req.query.bulk) === 'true' ? 'admin_bulk' : 'admin_single';
    const ingestCtx = { uploadedBy: actorId, organizationId: companyId };
    const results = [];
    for (const file of files) {
      results.push(await ingestUploadedFile(file, source, ingestCtx));
    }

    void writeAuditLog(actorId, 'CV_BATCH_COMPLETED', {
      totalFiles: files.length,
      processed: results.filter((r) => r.status === 'completed').length,
      failed: results.filter((r) => r.status === 'failed').length,
      duplicates: results.filter((r) => r.status === 'duplicate').length,
    });

    res.json({
      success: true,
      totalSubmitted: files.length,
      processed: results.filter((r) => r.status === 'completed').length,
      updatedExisting: results.filter((r) => r.dedupAction === 'version_updated').length,
      needsReview: results.filter((r) => r.status === 'needs_review').length,
      duplicates: results.filter((r) => r.status === 'duplicate').length,
      failed: results.filter((r) => r.status === 'failed').length,
      results,
    });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Ingestion progress
// ---------------------------------------------------------------------------

export const getIngestionProgress = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { batchId } = req.params;
    // The batch job map is in memory in queue.ts — expose via a simple query on import_jobs
    const result = await dbQuery(
      `SELECT id, status, total_rows, processed_rows, successful_rows, failed_rows, duplicate_rows, skipped_rows, completed_at
       FROM public.import_jobs WHERE id = $1`,
      [batchId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Batch not found' });
    res.json({ success: true, ...result.rows[0] });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Excel import batch
// ---------------------------------------------------------------------------

interface NormalizedImportRow {
  rowNumber: number;
  cleanedName: string;
  profileUrl?: string;
  email: string | null;
  phoneE164: string | null;
  phoneRaw: string | null;
  role: string | null;
  cleanCompany: string | null;
  city: string | null;
  stateRegion: string | null;
  experienceYears: number | null;
  salary: string | null;
  noticePeriod: string | null;
  skills: string[];
  education: CVRecord['education'];
  rawItem: any;
  strictKeys: string[];
  allKeys: string[];
  rejectionReason?: string;
}

function parseImportRow(item: any, idx: number): NormalizedImportRow {
  const { name: cleanedName, profileUrl: mdUrl } = cleanCandidateName(item.name || item.fullName || '');
  const profileUrl = mdUrl || (typeof item.profileUrl === 'string' && item.profileUrl.trim() ? item.profileUrl.trim() : undefined);
  const rawEmail = String(item.email || '').trim().toLowerCase();
  const email = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) && rawEmail !== 'hidden' ? rawEmail : null;
  const rawPhone = String(item.phone ?? item.phoneNumber ?? item.contactNumber ?? item.phoneE164 ?? '').trim();
  const phoneE164 = item.phoneE164 && typeof item.phoneE164 === 'string' && item.phoneE164.startsWith('+')
    ? item.phoneE164 : normalizePhone(rawPhone);
  const phoneRaw = rawPhone || null;
  const experienceYears = parseExperienceYears(item.experience ?? item.totalExperienceYears ?? item.totalWorkExperience ?? null);
  const rawRole = String(item.role || item.currentRole || item.currentJobTitle || '').trim();
  const role = rawRole || null;
  const company = String(item.company || item.currentCompany || '').trim();
  const cleanCompany = !company || company.toLowerCase() === 'hidden' ? null : (company || null);
  const location = String(item.location || item.currentLocation || '').trim();
  const city = location ? location.split(',')[0]?.trim() || null : null;
  const stateRegion = location.includes(',') ? location.split(',')[1]?.trim() || null : null;
  const salary = String(item.salary || item.currentSalary || item.currentAnnualSalary || '').trim() || null;
  const noticePeriod = String(item.noticePeriod || '').trim() || null;

  let skills: string[] = [];
  if (Array.isArray(item.skills) && item.skills.length > 0) {
    skills = item.skills.map((s: any) => String(s).trim()).filter(Boolean);
  } else if (typeof item.skills === 'string' && item.skills.trim()) {
    skills = item.skills.split(',').map((s: string) => s.trim()).filter(Boolean);
  }

  const education: CVRecord['education'] = [];
  if (item.highestEducation || item.highestEducationLevel || item.highestEducationInstitute) {
    education.push({
      degree: item.highestEducation || item.highestEducationLevel || undefined,
      field: item.highestEducationStream || undefined,
      institution: item.highestEducationInstitute || undefined,
      year: item.yearOfPassing ? String(item.yearOfPassing) : undefined,
    });
  }

  const strictKeys: string[] = [];
  if (phoneE164) strictKeys.push(`PHONE_E164:${phoneE164}`);
  const normEmail = normalizeEmail(email);
  if (normEmail) strictKeys.push(`EMAIL:${normEmail}`);
  const slug = normalizeLinkedInSlug(profileUrl);
  if (slug) strictKeys.push(`LINKEDIN_SLUG:${slug}`);
  const allKeys = phoneE164 ? [`PHONE_E164:${phoneE164}`] : strictKeys.length > 0 ? [strictKeys[0]] : [`NAME:${cleanedName.toLowerCase().replace(/\s+/g, '_')}`];

  return { rowNumber: typeof item.rowNumber === 'number' ? item.rowNumber : idx + 1, cleanedName, profileUrl, email, phoneE164: phoneE164 ?? null, phoneRaw, role, cleanCompany, city, stateRegion, experienceYears, salary, noticePeriod, skills, education, rawItem: item, strictKeys, allKeys, rejectionReason: item._rejectionReason };
}

function coalesceBucketRows(rows: NormalizedImportRow[]): NormalizedImportRow {
  const base = { ...rows[0] };
  const skillSet = new Set<string>(base.skills);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!base.email && r.email) base.email = r.email;
    if (!base.phoneE164 && r.phoneE164) { base.phoneE164 = r.phoneE164; base.phoneRaw = r.phoneRaw; }
    if (!base.profileUrl && r.profileUrl) base.profileUrl = r.profileUrl;
    if (!base.role && r.role) base.role = r.role;
    if (!base.cleanCompany && r.cleanCompany) base.cleanCompany = r.cleanCompany;
    if (!base.city && r.city) { base.city = r.city; base.stateRegion = base.stateRegion || r.stateRegion; }
    if (!base.salary && r.salary) base.salary = r.salary;
    if (!base.noticePeriod && r.noticePeriod) base.noticePeriod = r.noticePeriod;
    if (r.experienceYears !== null && (base.experienceYears === null || r.experienceYears > base.experienceYears)) base.experienceYears = r.experienceYears;
    if (base.education.length === 0 && r.education.length > 0) base.education = r.education;
    for (const s of r.skills) skillSet.add(s);
  }
  base.skills = Array.from(skillSet);
  return base;
}

function buildExtractedText(row: NormalizedImportRow): string {
  const parts: string[] = [`Candidate: ${row.cleanedName}`];
  if (row.phoneE164) parts.push(`Phone: ${row.phoneE164}`);
  if (row.email) parts.push(`Email: ${row.email}`);
  if (row.role) parts.push(`Role: ${row.role}`);
  if (row.experienceYears !== null) parts.push(`Experience: ${row.experienceYears} yrs`);
  if (row.cleanCompany) parts.push(`Company: ${row.cleanCompany}`);
  if (row.city) parts.push(`Location: ${row.city}${row.stateRegion ? `, ${row.stateRegion}` : ''}`);
  if (row.salary) parts.push(`Salary: ${row.salary}`);
  if (row.noticePeriod) parts.push(`Notice: ${row.noticePeriod}`);
  if (row.skills.length > 0) parts.push(`Skills: ${row.skills.join(', ')}`);
  if (row.education.length > 0) parts.push(`Education: ${row.education.map((e) => [e.degree, e.institution].filter(Boolean).join(' @ ')).join('; ')}`);
  if (row.profileUrl) parts.push(`Profile: ${row.profileUrl}`);
  return parts.join('\n');
}

export const importBatch = async (req: Request, res: Response, next: NextFunction) => {
  const t0 = Date.now();
  try {
    let records: any[];
    let originalFileName = 'candidates_import.xlsx';
    let dedupStrategy: 'SKIP_EXISTING' | 'UPDATE_BLANK_FIELDS' = 'SKIP_EXISTING';
    let preRejectedRows: Array<{ rowNumber: number; rawPayload: any; reason: string }> = [];
    let bodyBatchId: string | undefined;
    let summaryOnly = false;

    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('multipart/form-data')) {
      const file = req.file;
      if (!file) throw new AppError(400, 'Spreadsheet file is required');
      const ext = (file.originalname.split('.').pop() || '').toLowerCase();
      if (!['xlsx', 'xls', 'csv'].includes(ext)) throw new AppError(400, 'Unsupported spreadsheet format. Use .xlsx, .xls, or .csv');
      originalFileName = file.originalname;
      if (req.body?.dedupStrategy === 'UPDATE_BLANK_FIELDS') dedupStrategy = 'UPDATE_BLANK_FIELDS';

      const parsedSheet = await parseSpreadsheetFile(file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength) as ArrayBuffer);
      if (!parsedSheet.headers.some(Boolean) || parsedSheet.rows.length === 0) throw new AppError(400, 'The selected spreadsheet is empty or missing headers');

      let mapping = autoMapSpreadsheetHeaders(parsedSheet.headers);
      if (typeof req.body?.columnMapping === 'string' && req.body.columnMapping.trim()) {
        try {
          const parsed = JSON.parse(req.body.columnMapping);
          if (parsed && typeof parsed === 'object') mapping = parsed;
        } catch { throw new AppError(400, 'Invalid columnMapping JSON'); }
      }
      if (!mapping.name) throw new AppError(400, 'Could not detect a Candidate Name column in spreadsheet');
      if (!mapping.phone) throw new AppError(400, 'Could not detect a Phone Number column. Phone is required as the primary key.');

      const mapped = buildMappedSpreadsheetRecords(parsedSheet.headers, parsedSheet.rows, mapping, parsedSheet.headerRowIndex + 2);
      records = mapped.records;
      preRejectedRows = mapped.invalidRows.map((r) => ({ rowNumber: r.rowNumber, rawPayload: r, reason: r.error }));

      if (records.length === 0 && preRejectedRows.length > 0) {
        throw new AppError(400, `No importable rows found. All ${preRejectedRows.length} row(s) were rejected (missing name or invalid/missing phone).`);
      }
    } else {
      const body = req.body || {};
      records = body.records;
      if (typeof body.originalFileName === 'string' && body.originalFileName.trim()) originalFileName = body.originalFileName;
      if (body.dedupStrategy === 'UPDATE_BLANK_FIELDS') dedupStrategy = 'UPDATE_BLANK_FIELDS';
      bodyBatchId = body.batchId;
      summaryOnly = Boolean(body.summaryOnly);
      if (Array.isArray(body.preRejectedRows)) preRejectedRows = body.preRejectedRows;
    }

    if (!Array.isArray(records) || records.length === 0 || records.length > 5000) {
      return res.status(400).json({ error: 'Provide between 1 and 5000 records per request' });
    }

    const validRecords: any[] = [];
    for (const r of records) {
      const name = String(r.name || r.fullName || '').trim();
      const phoneRaw = String(r.phone ?? r.phoneNumber ?? r.contactNumber ?? r.phoneE164 ?? '').trim();
      const phoneE164 = (r.phoneE164 && typeof r.phoneE164 === 'string' && r.phoneE164.startsWith('+')) ? r.phoneE164 : normalizePhone(phoneRaw);
      if (!name) { preRejectedRows.push({ rowNumber: r.rowNumber ?? 0, rawPayload: r, reason: 'Missing candidate name' }); continue; }
      if (!phoneE164) { preRejectedRows.push({ rowNumber: r.rowNumber ?? 0, rawPayload: r, reason: phoneRaw ? 'Invalid phone format' : 'Missing phone number' }); continue; }
      validRecords.push(r);
    }
    records = validRecords;
    if (records.length === 0) return res.status(400).json({ error: 'Provide between 1 and 5000 records per request' });

    const actorId = req.auth!.userId;
    const actorCompanyId = req.auth!.organizationId ?? null;
    const parsedRows = records.map((r, idx) => parseImportRow(r, idx));
    const buckets = groupRows(parsedRows, (row) => row.allKeys);

    if (bodyBatchId !== undefined && (!isUuid(bodyBatchId) || !summaryOnly)) throw new AppError(400, 'Invalid spreadsheet batch identifier');
    const jobId = bodyBatchId || randomUUID();
    const digest = createHash('sha256').update(JSON.stringify([originalFileName, dedupStrategy, records])).digest('hex');
    const lockKeys = [jobId, ...parsedRows.flatMap((row) => row.allKeys)];

    const result = await withIngestionTransaction(lockKeys, async () => {
      if (bodyBatchId) {
        const prior = await dbQuery('SELECT validation_summary, created_by_id FROM public.import_jobs WHERE id = $1', [jobId]);
        if (prior.rowCount) {
          const { validation_summary: saved, created_by_id } = prior.rows[0];
          if (saved?.digest !== digest || created_by_id !== actorId) throw new AppError(409, 'Batch identifier already in use');
          const { digest: _digest, ...counts } = saved;
          return counts;
        }
      }

      let createdCount = 0, updatedCount = 0, skippedCount = 0, duplicatePhoneCount = 0;
      const failedCount = preRejectedRows.length;
      const createdRecords: CVRecord[] = [];
      const importAuditRows: Array<{ rowNumber: number; rawPayload: any; status: string; candidateId?: string | null; errorMessage?: string | null }> = [];

      for (const rejected of preRejectedRows) {
        importAuditRows.push({ rowNumber: rejected.rowNumber, rawPayload: rejected.rawPayload, status: 'REJECTED', errorMessage: rejected.reason });
      }

      const phonesToCheck = buckets.map((b) => b[0].phoneE164).filter((p): p is string => !!p);
      const exactPhoneMap = new Map<string, { candidateId: string }>();
      const last10PhoneMap = new Map<string, { candidateId: string }>();

      if (phonesToCheck.length > 0) {
        const last10List = [...new Set(phonesToCheck.map((p) => p.replace(/[^\d]/g, '').slice(-10)))];
        const batchRes = await dbQuery<{ candidate_id: string; fingerprint_value: string }>(
          `SELECT DISTINCT ON (fp.candidate_id) fp.candidate_id, fp.fingerprint_value
           FROM public.candidate_identity_fingerprints fp
           JOIN public.candidates c ON c.id = fp.candidate_id
           WHERE fp.fingerprint_type = 'PHONE_E164' AND c.status NOT IN ('DEACTIVATED', 'MERGED')
             AND (fp.fingerprint_value = ANY($1::text[]) OR RIGHT(REGEXP_REPLACE(fp.fingerprint_value, '[^0-9]', '', 'g'), 10) = ANY($2::text[]))`,
          [phonesToCheck, last10List]
        );
        for (const row of batchRes.rows) {
          exactPhoneMap.set(row.fingerprint_value, { candidateId: row.candidate_id });
          const d10 = row.fingerprint_value.replace(/[^\d]/g, '').slice(-10);
          if (!last10PhoneMap.has(d10)) last10PhoneMap.set(d10, { candidateId: row.candidate_id });
        }
      }

      function lookupPhone(e164: string | null) {
        if (!e164) return null;
        return exactPhoneMap.get(e164) ?? last10PhoneMap.get(e164.replace(/[^\d]/g, '').slice(-10)) ?? null;
      }

      for (const bucketRows of buckets) {
        const intraFileDupRows = bucketRows.slice(1);
        const consolidated = dedupStrategy === 'UPDATE_BLANK_FIELDS' ? coalesceBucketRows(bucketRows) : bucketRows[0];

        if (intraFileDupRows.length > 0) {
          duplicatePhoneCount += intraFileDupRows.length;
          for (const dup of intraFileDupRows) {
            importAuditRows.push({ rowNumber: dup.rowNumber, rawPayload: dup.rawItem, status: dedupStrategy === 'UPDATE_BLANK_FIELDS' ? 'COALESCED_IN_BATCH' : 'DUPLICATE_PHONE_SKIPPED', errorMessage: dedupStrategy === 'UPDATE_BLANK_FIELDS' ? 'Duplicate phone in spreadsheet — merged non-blank fields into consolidated record.' : `Duplicate phone (${dup.phoneE164}) in spreadsheet — skipped.` });
          }
          if (dedupStrategy === 'SKIP_EXISTING') skippedCount += intraFileDupRows.length;
        }

        const phoneHit = lookupPhone(consolidated.phoneE164);
        const existingMatch = phoneHit ? { matchType: 'strict_identity' as const, matchedBy: 'phone' as const, candidate: { id: phoneHit.candidateId } } : null;

        if (existingMatch) {
          duplicatePhoneCount++;
          if (dedupStrategy === 'SKIP_EXISTING') {
            skippedCount++;
            importAuditRows.push({ rowNumber: consolidated.rowNumber, rawPayload: consolidated.rawItem, status: 'DUPLICATE_PHONE_SKIPPED', candidateId: existingMatch.candidate.id, errorMessage: `Phone ${consolidated.phoneE164} already exists; skipped.` });
            continue;
          }
          const { cv: updatedCv, updatedFields } = await enrichExistingCandidateBlankFields(existingMatch.candidate.id, { designation: consolidated.role ?? undefined, current_company: consolidated.cleanCompany, city: consolidated.city, state_region: consolidated.stateRegion, experience_years: consolidated.experienceYears, skills: consolidated.skills, email: consolidated.email, phone: consolidated.phoneE164, salary: consolidated.salary, notice_period: consolidated.noticePeriod, profile_url: consolidated.profileUrl, education: consolidated.education });
          updatedCount++;
          createdRecords.push(updatedCv);
          importAuditRows.push({ rowNumber: consolidated.rowNumber, rawPayload: consolidated.rawItem, status: 'UPDATED_EXISTING', candidateId: updatedCv.id, errorMessage: updatedFields.length > 0 ? `Enriched blank fields (${updatedFields.join(', ')}) on existing candidate.` : 'Existing candidate verified; no new blank fields to fill.' });
          continue;
        }

        const newRecord = await createCV({
          file_storage_path: '', original_file_name: originalFileName, mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', file_size_bytes: 0,
          full_name: consolidated.cleanedName, designation_original: consolidated.role ?? null, designation_normalized: consolidated.role ?? null,
          city: consolidated.city ?? null, state_region: consolidated.stateRegion ?? null, country: 'India', experience_years: consolidated.experienceYears ?? null,
          skills: consolidated.skills, education: consolidated.education, current_company: consolidated.cleanCompany ?? null, previous_companies: [],
          extracted_text: buildExtractedText(consolidated), processing_status: 'completed', parser_confidence: { full_name: 1.0, phone: 1.0, designation_normalized: consolidated.role ? 0.95 : 0, experience_years: consolidated.experienceYears !== null ? 0.90 : 0 },
          source: 'excel_import', has_cv: false, cv_status: 'NOT_AVAILABLE', email: consolidated.email ?? null, phone: consolidated.phoneE164 ?? null,
          salary: consolidated.salary ?? null, notice_period: consolidated.noticePeriod ?? null, profile_url: consolidated.profileUrl ?? null,
          organization_id: actorCompanyId, uploaded_by: actorId,
        }, { skipHydrate: summaryOnly });

        createdRecords.push(newRecord);
        createdCount++;
        importAuditRows.push({ rowNumber: consolidated.rowNumber, rawPayload: consolidated.rawItem, status: 'SUCCESS', candidateId: newRecord.id });
      }

      const summary = { success: true, total: records.length + preRejectedRows.length, createdCount, updatedCount, skippedCount, duplicatePhoneCount, failedCount };
      await recordImportJobSummary({ jobId, summary: { digest, ...summary }, sourceType: 'EXCEL_UPLOAD', originalFilename: originalFileName, dedupStrategy, createdByUserId: actorId, totalRows: records.length + preRejectedRows.length, successfulRows: createdCount + updatedCount, duplicateRows: duplicatePhoneCount, skippedRows: skippedCount, failedRows: failedCount, rows: importAuditRows });
      return { ...summary, records: summaryOnly ? undefined : createdRecords };
    });

    console.log(`Import batch: ${result.createdCount}C ${result.updatedCount}U ${result.skippedCount}S in ${Date.now() - t0}ms`);
    res.json(result);
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Recruiter CV search
// ---------------------------------------------------------------------------

export const searchCvs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = req.query;
    const query = String(q.query || '').trim() || undefined;
    const designation = String(q.designation || '').trim() || undefined;
    const city = String(q.city || '').trim() || undefined;
    const country = String(q.country || '').trim() || undefined;
    const minExp = q.minExp ? parseFloat(String(q.minExp)) : undefined;
    const maxExp = q.maxExp ? parseFloat(String(q.maxExp)) : undefined;
    const skillsParam = String(q.skills || '').trim();
    const skills = skillsParam ? skillsParam.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
    const limit = Math.min(100, Math.max(1, parseInt(String(q.limit || '50'), 10) || 50));
    const offset = Math.min(100000, Math.max(0, parseInt(String(q.offset || '0'), 10) || 0));
    const cursor_created_at = String(q.cursor_created_at || '').trim() || undefined;
    const cursor_id = String(q.cursor_id || '').trim() || undefined;
    const cvStatus = String(q.cvStatus || '').trim() || undefined;
    const hasCv = q.hasCv !== undefined ? String(q.hasCv) === 'true' : undefined;

    const filters = { status: 'completed' as const, query, designation, city, country, minExperience: minExp, maxExperience: maxExp, skills, hasCv, cvStatus, limit, offset, cursor_created_at, cursor_id };
    const { value, cached } = await cachedSearch('recruiter-search', filters, async () => {
      const { data: cvs, total, next_cursor, has_more } = await getCVs(filters);
      const sanitizedCVs = cvs.map((cv) => ({ id: cv.id, full_name: cv.full_name, designation_original: cv.designation_original, designation_normalized: cv.designation_normalized, city: cv.city, state_region: cv.state_region, country: cv.country, experience_years: cv.experience_years, skills: cv.skills, current_company: cv.current_company, education: cv.education, has_cv: cv.has_cv ?? true, cv_status: cv.cv_status || (cv.has_cv === false ? 'WITHOUT_CV' : 'WITH_CV'), profile_url: cv.profile_url, created_at: cv.created_at, original_file_name: cv.original_file_name }));
      return { success: true, total, limit, offset, next_cursor: next_cursor || null, has_more: Boolean(has_more), cvs: sanitizedCVs };
    });

    res.json({ ...value, cached });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Get CV by ID
// ---------------------------------------------------------------------------

export const getCvById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = getOrgId(req);
    const cv = await getCVByIdForOrg(req.params.id, orgId);
    if (!cv || cv.processing_status !== 'completed') return res.status(404).json({ error: 'CV record not found or inaccessible' });

    void logCVAccess({ cv_id: cv.id, user_id: req.auth!.userId, company_id: req.auth!.organizationId || '', action: 'view' });
    res.json({ success: true, cv });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Download URL
// ---------------------------------------------------------------------------

export const getDownloadUrl = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = getOrgId(req);
    const cv = await getCVByIdForOrg(req.params.id, orgId);
    if (!cv || cv.processing_status !== 'completed') return res.status(404).json({ error: 'CV record not found' });
    if (!cv.has_cv || !cv.file_storage_path) return res.status(404).json({ error: 'No CV file is attached to this candidate profile' });

    await logCVAccess({ cv_id: cv.id, user_id: req.auth!.userId, company_id: req.auth!.organizationId || '', action: 'download' });

    if (/^https?:\/\//i.test(cv.file_storage_path)) {
      return res.json({ success: true, downloadUrl: cv.file_storage_path, fileName: cv.original_file_name, expiresInSeconds: 60 });
    }
    if (!isR2Configured()) return res.status(503).json({ error: 'Cloudflare R2 is not configured.' });

    const fileName = cv.original_file_name || 'Resume.pdf';
    const signed = createSignedDownloadUrl(cv.file_storage_path, fileName, 60);
    res.json({ success: true, downloadUrl: signed.url, fileName, expiresInSeconds: 60, expiresAt: signed.expiresAt });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// File download proxy
// ---------------------------------------------------------------------------

export const downloadFile = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const storagePath = String(req.query.path || '').trim();
    const fileName = String(req.query.name || 'Resume.pdf').trim();
    const exp = String(req.query.exp || '').trim() || null;
    const sig = String(req.query.sig || '').trim() || null;

    if (!storagePath) return res.status(400).json({ error: 'Missing object storage path' });
    if (!verifySignedDownloadToken(storagePath, fileName, exp, sig)) return res.status(403).json({ error: 'Invalid or expired download link. Please request a fresh download.' });
    if (!isR2Configured()) return res.status(503).json({ error: 'Cloudflare R2 object storage is not configured.' });

    const { buffer, contentType } = await getFromStorage(storagePath);
    const safeDownloadName = fileName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', contentType || 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(Buffer.from(buffer));
  } catch (err: any) {
    const status = err?.message?.includes('not found') ? 404 : 500;
    res.status(status).json({ error: 'Failed to stream CV from Cloudflare R2' });
  }
};

// ---------------------------------------------------------------------------
// Candidate dossier
// ---------------------------------------------------------------------------

function createAnonymizedIdentity(candidate: any, mode: 'ID' | 'FIRST_NAME' = 'ID') {
  const cleanId = (candidate.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '7352';
  const anonymizedId = `PIN-${cleanId}`;
  let anonymizedName = `Candidate #${anonymizedId}`;
  if (mode === 'FIRST_NAME' && candidate.full_name) {
    const parts = candidate.full_name.trim().split(/\s+/);
    const firstName = parts[0];
    const lastInitial = parts.length > 1 ? ` ${parts[1][0]}.` : '';
    anonymizedName = `${firstName}${lastInitial} (#${anonymizedId})`;
  }
  return { anonymizedId, anonymizedName };
}

function generateFallbackDossier(candidate: any, anonymizedId: string, anonymizedName: string) {
  const role = candidate.designation_normalized || candidate.designation_original || 'Technical Professional';
  const exp = candidate.experience_years ? `${candidate.experience_years} years` : 'established';
  const skills = candidate.skills || [];
  return { anonymizedId, anonymizedName, headline: `${role} with ${exp} of hands-on technical experience`, designation: role, experienceYears: candidate.experience_years ?? null, city: candidate.city ?? 'Metro Area', country: candidate.country ?? 'India', executiveSummary: `${anonymizedName} is a high-caliber ${role} with ${exp} of proven delivery.`, coreCompetencies: skills.slice(0, 6), keyAccomplishments: [`Delivered production solutions utilizing ${skills.slice(0, 3).join(', ') || 'modern engineering stack'}.`, `Demonstrated scalable architecture design and cross-functional team collaboration.`, `Maintained high delivery quality and performance benchmarks.`], idealFitRoles: [role, `Senior ${role}`], domainExperience: ['Technology Services', 'Product Engineering'], categorizedSkills: { core: skills.slice(0, 5), frameworksAndTools: skills.slice(5, 12), practices: ['Agile / Scrum', 'CI/CD Pipelines', 'Clean Architecture'] }, careerTimeline: (candidate.previous_companies || []).map((p: any) => ({ role: p.role || role, companyCategory: p.company ? 'Private Enterprise' : 'Confidential Employer', duration: p.duration || undefined })), education: (candidate.education || []).map((e: any) => ({ degree: e.degree, institution: e.institution, year: e.year })), agencyBranding: { agencyName: 'Pinclouds Talent Intelligence', confidentialityNotice: 'CONFIDENTIAL CANDIDATE DOSSIER. Prepared exclusively for client evaluation.', generatedDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } };
}

export const getDossier = async (req: Request, res: Response, next: NextFunction) => {
  const orgId = getOrgId(req);
  const mode: 'ID' | 'FIRST_NAME' = req.method === 'POST' && req.body?.anonymizationMode === 'FIRST_NAME' ? 'FIRST_NAME' : 'ID';
  try {
    const candidate = await getCVByIdForOrg(req.params.id, orgId);
    if (!candidate || candidate.processing_status !== 'completed') return res.status(404).json({ error: 'Candidate not found' });

    const { anonymizedId, anonymizedName } = createAnonymizedIdentity(candidate, mode);
    const role = candidate.designation_normalized || candidate.designation_original || 'Technical Specialist';
    const skillsList = (candidate.skills || []).join(', ');
    const bioText = (candidate.extracted_text || '').slice(0, 3000);

    try {
      const aiResponse = await generateGroqCompletion({ messages: [{ role: 'system', content: 'You are an elite executive talent dossier generator. Return only strictly valid JSON.' }, { role: 'user', content: `You are an executive staffing partner writing a polished, confidential candidate presentation dossier.\nCandidate Info:\n- Role: ${role}\n- Experience: ${candidate.experience_years || 3} Years\n- City: ${candidate.city || 'Metro'}, ${candidate.country || 'India'}\n- Skills: ${skillsList}\n- CV Summary:\n${bioText}\n\nAnonymize as "${anonymizedName}". Return JSON: {"headline":"...","executiveSummary":"...","coreCompetencies":[],"keyAccomplishments":[],"idealFitRoles":[],"domainExperience":[],"categorizedSkills":{"core":[],"frameworksAndTools":[],"practices":[]}}` }], temperature: 0.2, jsonMode: true });
      if (aiResponse.json?.executiveSummary) {
        const a = aiResponse.json;
        const dossier = { anonymizedId, anonymizedName, headline: a.headline || `${role} — Technical Professional`, designation: role, experienceYears: candidate.experience_years ?? null, city: candidate.city ?? 'Metro Area', country: candidate.country ?? 'India', executiveSummary: a.executiveSummary, coreCompetencies: a.coreCompetencies || candidate.skills.slice(0, 6), keyAccomplishments: a.keyAccomplishments || [`Demonstrated mastery in ${skillsList.slice(0, 60)}`], idealFitRoles: a.idealFitRoles || [role], domainExperience: a.domainExperience || ['Engineering & Software'], categorizedSkills: a.categorizedSkills || { core: candidate.skills.slice(0, 4), frameworksAndTools: candidate.skills.slice(4, 10), practices: ['Clean Code', 'Agile Delivery', 'System Design'] }, careerTimeline: (candidate.previous_companies || []).map((p: any) => ({ role: p.role || role, companyCategory: p.company ? 'Enterprise / Growth Organization' : 'Confidential Employer', duration: p.duration })), education: (candidate.education || []).map((e: any) => ({ degree: e.degree, institution: e.institution, year: e.year })), agencyBranding: { agencyName: 'Pinclouds Talent Intelligence', confidentialityNotice: 'CONFIDENTIAL CANDIDATE DOSSIER. Prepared exclusively for client evaluation. Direct candidate solicitation is strictly protected.', generatedDate: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } };
        return res.json({ success: true, dossier, aiModel: aiResponse.model, latencyMs: aiResponse.latencyMs });
      }
    } catch { /* fall through to fallback */ }

    res.json({ success: true, dossier: generateFallbackDossier(candidate, anonymizedId, anonymizedName), isFallback: true });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Outreach generation
// ---------------------------------------------------------------------------

const OUTREACH_SYSTEM_PROMPT = `You are an elite tech recruitment copywriter for Pinclouds Talent OS. Generate hyper-personalized outreach across WhatsApp, Email, and LinkedIn. Output ONLY strictly valid JSON: {"whatsapp":"...","email":{"subject":"...","body":"..."},"linkedin":"...","personalizationPoints":[]}`;

function generateFallbackOutreach(candidate: any, targetRole: string, companyName: string, salaryRange: string, keyPerks: string) {
  const firstName = (candidate.full_name || 'Candidate').split(' ')[0];
  const skillsPreview = (candidate.skills || []).slice(0, 3).join(', ') || 'software engineering';
  const exp = candidate.experience_years ? `${candidate.experience_years} years` : 'proven';
  return { whatsapp: `Hi ${firstName}! 👋 Impressed by your ${exp} with *${skillsPreview}*.\n\nWe're hiring a *${targetRole}* at *${companyName}* (${salaryRange ? `package: ${salaryRange}, ` : ''}${keyPerks || 'flexible remote setup'}).\n\nOpen for a quick 5-min chat this week?`, email: { subject: `${targetRole} Opportunity at ${companyName} — Impressed by your ${skillsPreview} background`, body: `Hi ${firstName},\n\nI came across your profile on Pinclouds and was impressed by your track record in ${skillsPreview} and ${exp} of hands-on delivery.\n\nWe're partnering with ${companyName} to hire an exceptional ${targetRole}. The position offers ${salaryRange ? `a competitive package of ${salaryRange}` : 'top-of-market compensation'}, along with ${keyPerks || 'strong team ownership and flexible remote options'}.\n\nWould you have 10-15 minutes this week for a brief introductory conversation?\n\nBest regards,\nRecruitment Team` }, linkedin: `Hi ${firstName}, noticed your strong background in ${skillsPreview} and wanted to connect. We're looking for a ${targetRole} to join ${companyName}. Are you open to a quick chat?`, personalizationPoints: [`Referenced candidate's background in ${skillsPreview}`, `Highlighted target role of ${targetRole} at ${companyName}`] };
}

export const generateOutreach = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = getOrgId(req);
    const candidate = await getCVByIdForOrg(req.params.id, orgId);
    if (!candidate || candidate.processing_status !== 'completed') return res.status(404).json({ error: 'Candidate profile not found' });

    const body = req.body || {};
    const targetRole = body.targetRole?.trim() || candidate.designation_normalized || candidate.designation_original || 'Senior Software Engineer';
    const companyName = body.companyName?.trim() || 'Fast-Growing Tech Enterprise';
    const salaryRange = body.salaryRange?.trim() || (candidate.salary ? `₹${candidate.salary}` : 'Competitive Market CTC');
    const keyPerks = body.keyPerks?.trim() || 'Flexible Hybrid/Remote, Fast Growth';
    const tone = body.tone?.trim() || 'enthusiastic';

    const userPrompt = `Candidate: ${candidate.full_name}, Role: ${candidate.designation_normalized || 'Engineer'}, Exp: ${candidate.experience_years || 'N/A'} yrs, Location: ${candidate.city || 'India'}, Skills: ${(candidate.skills || []).slice(0, 10).join(', ')}\nTarget: ${targetRole} at ${companyName}, Salary: ${salaryRange}, Perks: ${keyPerks}, Tone: ${tone}`;

    let outreachData;
    let latencyMs = 0;
    try {
      const completion = await generateGroqCompletion({ model: 'openai/gpt-oss-120b', messages: [{ role: 'system', content: OUTREACH_SYSTEM_PROMPT }, { role: 'user', content: userPrompt }], jsonMode: true, temperature: 0.3, maxTokens: 1200 });
      latencyMs = completion.latencyMs;
      const parsed = completion.json;
      if (parsed && typeof parsed.whatsapp === 'string' && parsed.email?.body) {
        outreachData = { whatsapp: parsed.whatsapp, email: { subject: parsed.email.subject || `${targetRole} Opportunity at ${companyName}`, body: parsed.email.body }, linkedin: parsed.linkedin || parsed.whatsapp, personalizationPoints: Array.isArray(parsed.personalizationPoints) ? parsed.personalizationPoints : [`Personalized for ${candidate.full_name || 'candidate'}`] };
      } else { throw new Error('AI returned unexpected JSON schema'); }
    } catch { outreachData = generateFallbackOutreach(candidate, targetRole, companyName, salaryRange, keyPerks); }

    res.json({ success: true, outreach: outreachData, candidateInfo: { id: candidate.id, fullName: candidate.full_name || 'Candidate', phone: candidate.phone || null, email: candidate.email || null, designation: candidate.designation_normalized || candidate.designation_original || 'Software Engineer', experienceYears: candidate.experience_years ?? null, city: candidate.city || null, skills: candidate.skills || [] }, latencyMs });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// JD-based search
// ---------------------------------------------------------------------------

export const jdSearch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jdText, designationFilter, minExp } = req.body || {};
    if (!jdText || jdText.trim().length < 20) return res.status(400).json({ error: 'Please provide a valid job description with at least 20 characters.' });

    const jdSkills = extractSkillsFromText(jdText);
    const filters = { status: 'completed' as const, designation: designationFilter || undefined, minExperience: minExp ? parseFloat(minExp) : undefined, skills: jdSkills.length > 0 ? jdSkills : undefined, limit: 200 };

    const { value } = await cachedSearch('jd-search', { ...filters, jdText: jdText.trim().slice(0, 500) }, async () => {
      const { data: cvs } = await getCVs(filters);
      const scoredCandidates = cvs.map((cv) => {
        const fullText = cv.extracted_text || `${cv.full_name} ${cv.designation_original} ${(cv.skills || []).join(' ')}`;
        const matchResult = compareCVWithJD(fullText, { skills: cv.skills, experience_years: cv.experience_years, designation_original: cv.designation_original, designation_normalized: cv.designation_normalized, current_company: cv.current_company, education: cv.education }, jdText);
        return { cv: { id: cv.id, full_name: cv.full_name, designation_original: cv.designation_original, designation_normalized: cv.designation_normalized, city: cv.city, country: cv.country, experience_years: cv.experience_years, skills: cv.skills, current_company: cv.current_company, has_cv: cv.has_cv ?? true }, matchScore: matchResult.score, roleAlignment: matchResult.roleAlignment, matchedSkills: matchResult.skillsAnalysis.matched, missingOrUnclear: matchResult.skillsAnalysis.missingOrUnclear, experienceAssessment: matchResult.experienceAnalysis.assessment, evidenceSnippets: matchResult.evidenceSnippets };
      });
      scoredCandidates.sort((a, b) => b.matchScore - a.matchScore);
      return { success: true, totalMatched: scoredCandidates.length, jdSkillsExtracted: jdSkills, candidates: scoredCandidates };
    });

    res.json(value);
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------
// Public CV upload (magic token)
// ---------------------------------------------------------------------------

const RESUME_PARSER_SYSTEM_PROMPT = `You are an expert resume parsing engine. Extract key verified fields into clean JSON. Output ONLY strictly valid JSON: {"skills":[],"designation":"...","experienceYears":4.5,"currentCompany":"...","education":[],"summary":"..."}`;

export const getCvUploadInfo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const info = await getCvRequestByToken(req.params.token);
    if (!info.valid) return res.status(404).json({ error: info.message || 'Invalid or expired upload link' });
    res.json(info);
  } catch (err) {
    next(err);
  }
};

export const submitCvUpload = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const link = await getCvRequestByToken(req.params.token);
    if (!link?.valid) return res.status(404).json({ error: 'Invalid or expired link' });

    const file = req.file as MulterFile | undefined;
    if (!file) return res.status(400).json({ error: 'CV file is required' });
    const ext = (file.originalname.split('.').pop() || '').toLowerCase();
    if (!['pdf', 'docx', 'doc'].includes(ext)) return res.status(400).json({ error: 'Only PDF, DOCX, and DOC files are allowed' });
    if (file.size > 10 * 1024 * 1024) return res.status(400).json({ error: 'File too large (max 10 MB)' });

    const { extractedText, mimeType, processingStatus } = await readCvDocument(file.buffer, file.originalname);
    let enrichmentData: EnrichedCandidateData = { extractedText };
    if (processingStatus === 'completed') {
      const metadata = extractMetadataHeuristically(extractedText, file.originalname);
      enrichmentData = { extractedText, skills: metadata.skills, city: metadata.city ?? undefined, designation: metadata.designation_original ?? undefined, experienceYears: metadata.experience_years ?? undefined };
    }

    if (processingStatus === 'completed' && process.env.GROQ_API_KEY) {
      try {
        const completion = await generateGroqCompletion({ model: 'openai/gpt-oss-120b', messages: [{ role: 'system', content: RESUME_PARSER_SYSTEM_PROMPT }, { role: 'user', content: extractedText.slice(0, 6000) }], jsonMode: true, temperature: 0.1, maxTokens: 1000 });
        const parsed = completion.json;
        if (parsed && typeof parsed === 'object') {
          enrichmentData = { ...enrichmentData, skills: Array.from(new Set([...(enrichmentData.skills || []), ...(Array.isArray(parsed.skills) ? parsed.skills.filter((s: unknown): s is string => typeof s === 'string' && !!s.trim()).map((s: string) => s.trim()) : [])])), designation: typeof parsed.designation === 'string' && parsed.designation.trim() ? parsed.designation.trim().slice(0, 150) : enrichmentData.designation, experienceYears: typeof parsed.experienceYears === 'number' && Number.isFinite(parsed.experienceYears) && parsed.experienceYears >= 0 && parsed.experienceYears <= 80 ? parsed.experienceYears : enrichmentData.experienceYears, currentCompany: typeof parsed.currentCompany === 'string' && parsed.currentCompany.trim() ? parsed.currentCompany.trim().slice(0, 150) : undefined, education: Array.isArray(parsed.education) ? parsed.education : [], summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : undefined };
        }
      } catch { /* continue */ }
    }

    const storageResult = await uploadToStorage(file.buffer, file.originalname, mimeType);
    let result;
    try {
      result = await saveRequestedCv(req.params.token, file.originalname, storageResult.fileSizeBytes, enrichmentData, { fileStoragePath: storageResult.storagePath, mimeType, processingStatus, contentHash: storageResult.fileHashSha256 });
    } catch (repoErr) {
      await deleteFromStorage(storageResult.storagePath).catch(() => {});
      throw repoErr;
    }

    if (!result.success) {
      await deleteFromStorage(storageResult.storagePath);
      return res.status(409).json({ error: 'Upload link is no longer available' });
    }
    res.json({ ...result, processingStatus, extracted: processingStatus === 'completed' ? { skills: enrichmentData.skills || [], designation: enrichmentData.designation, experienceYears: enrichmentData.experienceYears, currentCompany: enrichmentData.currentCompany, summary: enrichmentData.summary, addedSkillsCount: result.addedSkills?.length || 0 } : null });
  } catch (err) {
    next(err);
  }
};
