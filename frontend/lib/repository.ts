import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { afterIngestionCommit, dbQuery, withTransaction } from './db/postgres';
import { isUuid } from './auth/sessionResolver';
import { invalidateSearchCache } from './cache/searchCache';
import {
  normalizeEmail,
  normalizePhone,
  normalizeLinkedInSlug,
  buildSoftIdentityKey,
  extractIdentityFingerprints,
} from './identity/normalizer';
import {
  CVRecord,
  RecruiterNote,
  CVAccessLog,
  OrganizationMember,
  ProcessingStatus,
} from './types/cv';

// ==============================================================================
// TYPES (Exported API compatibility)
// ==============================================================================

export interface MockCvRequest {
  id: string;
  candidate_id: string;
  candidate_name: string;
  candidate_role?: string;
  candidate_company?: string;
  candidate_city?: string;
  candidate_experience?: number | null;
  candidate_skills?: string[];
  token: string;
  status: 'PENDING' | 'OPENED' | 'UPLOADED' | 'EXPIRED';
  expires_at: string;
  opened_at?: string | null;
  uploaded_at?: string | null;
  created_at: string;
}

export interface EnrichedCandidateData {
  skills?: string[];
  designation?: string;
  experienceYears?: number;
  currentCompany?: string;
  education?: Array<{ degree?: string; field?: string; institution?: string; year?: number | string }>;
  extractedText?: string;
  summary?: string;
  current_company?: string;
  current_job_title?: string;
  city?: string;
  experience_years?: number;
  phone?: string;
  notice_period?: string;
  salary?: string;
}

export interface AccessLogViewRow extends CVAccessLog {
  actor_name?: string | null;
  actor_email?: string | null;
  organization_name?: string | null;
  candidate_name?: string | null;
}

// ==============================================================================
// HELPERS & TENANT RESOLUTION
// ==============================================================================


function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

function splitName(fullName?: string | null): { firstName: string; lastName: string | null } {
  const clean = (fullName || 'Candidate').trim();
  const parts = clean.split(/\s+/);
  if (parts.length <= 1) {
    return { firstName: clean.slice(0, 100), lastName: null };
  }
  return {
    firstName: parts[0].slice(0, 100),
    lastName: parts.slice(1).join(' ').slice(0, 100) || null,
  };
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeDegreeType(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('phd') || s.includes('doctor')) return 'DOCTORATE';
  if (
    s.includes('master') ||
    s.includes('m.tech') ||
    s.includes('mtech') ||
    s.includes('m.sc') ||
    s.includes('msc') ||
    s.includes('mca') ||
    s.includes('mba') ||
    s.includes('m.e')
  ) {
    return 'MASTERS';
  }
  if (
    s.includes('bachelor') ||
    s.includes('b.tech') ||
    s.includes('btech') ||
    s.includes('b.e') ||
    s.includes('b.sc') ||
    s.includes('bsc') ||
    s.includes('bca') ||
    s.includes('b.a') ||
    s.includes('b.com')
  ) {
    return 'BACHELORS';
  }
  if (s.includes('diploma')) return 'DIPLOMA';
  if (s.includes('12th') || s.includes('10th') || s.includes('secondary') || s.includes('high school')) {
    return 'SECONDARY';
  }
  return 'OTHER';
}

function mapDbDocStatusToFrontend(status?: string | null): ProcessingStatus {
  switch (status) {
    case 'COMPLETED':
    case 'PARSED':
      return 'completed';
    case 'FAILED':
    case 'REJECTED_MALICIOUS':
      return 'failed';
    case 'PENDING':
    case 'PENDING_UPLOAD':
      return 'uploaded';
    case 'QUEUED':
      return 'queued';
    case 'NEEDS_HUMAN_REVIEW':
      return 'needs_review';
    case 'SCANNING_VIRUS':
    case 'EXTRACTING_TEXT':
    case 'PARSING_DATA':
    case 'RESOLVING_CANDIDATE':
    case 'PARSING':
      return 'processing';
    default:
      return 'completed';
  }
}

function mapFrontendDocStatusToDb(status?: string | null): string {
  switch (status) {
    case 'failed':
      return 'FAILED';
    case 'queued':
      return 'QUEUED';
    case 'uploaded':
      return 'PENDING';
    case 'needs_review':
      return 'NEEDS_HUMAN_REVIEW';
    case 'processing':
      return 'PARSING_DATA';
    case 'completed':
    default:
      return 'COMPLETED';
  }
}

function mapDbSourceToFrontend(sourceType?: string | null): CVRecord['source'] {
  switch (sourceType) {
    case 'ADMIN_BULK_CSV_IMPORT':
      return 'excel_import';
    case 'CV_PARSER_INGESTION':
      return 'admin_bulk';
    case 'CANDIDATE_SELF_SUBMISSION':
      return 'public_comparison';
    case 'ADMIN_MANUAL_ENTRY':
    default:
      return 'admin_single';
  }
}

function mapFrontendSourceToDb(source?: string | null): string {
  switch (source) {
    case 'excel_import':
      return 'ADMIN_BULK_CSV_IMPORT';
    case 'admin_bulk':
      return 'CV_PARSER_INGESTION';
    case 'public_comparison':
      return 'CANDIDATE_SELF_SUBMISSION';
    case 'admin_single':
    default:
      return 'ADMIN_MANUAL_ENTRY';
  }
}

function computeQualityScore(input: {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  skills?: string[];
  designation?: string | null;
  city?: string | null;
  has_cv?: boolean;
}): number {
  let score = 20;
  if (input.full_name) score += 15;
  if (input.email) score += 15;
  if (input.phone) score += 10;
  if (input.designation) score += 10;
  if (input.city) score += 5;
  if (input.skills && input.skills.length > 0) score += 15;
  if (input.has_cv) score += 10;
  return Math.min(100, score);
}

/**
 * Resolves a valid PostgreSQL `organizations.id` UUID.
 */
async function resolveOrganizationId(
  companyId?: string | null,
  client?: PoolClient
): Promise<string | null> {
  const exec = client ? client.query.bind(client) : dbQuery;

  if (companyId && isUuid(companyId)) {
    const check = await exec<{ id: string }>(
      `SELECT id FROM public.organizations WHERE id = $1 LIMIT 1`,
      [companyId.trim()]
    );
    if (check.rows[0]) return check.rows[0].id;
  }

  return null;
}

/**
 * Resolves a valid PostgreSQL `users.id` UUID for FK integrity on notes/requests/audit logs.
 */
async function resolveUserId(
  userId?: string | null,
  client?: PoolClient
): Promise<string | null> {
  const exec = client ? client.query.bind(client) : dbQuery;

  if (userId && isUuid(userId)) {
    const check = await exec<{ id: string }>(
      `SELECT id FROM public.users WHERE id = $1 LIMIT 1`,
      [userId.trim()]
    );
    if (check.rows[0]) return check.rows[0].id;
  }

  return null;
}

// ==============================================================================
// CANDIDATE / CV HYDRATION & MAPPING
// ==============================================================================

interface BaseCandidateRow {
  id: string;
  status: string;
  source_type: string;
  has_cv: boolean;
  total_experience_months: number;
  current_job_title: string | null;
  current_company: string | null;
  current_city: string | null;
  current_state: string | null;
  current_country: string;
  primary_skills_summary: string[] | null;
  organization_id: string | null;
  uploaded_by: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  full_name: string | null;
  summary: string | null;
  headline: string | null;
  linkedin_url: string | null;
  highest_degree: string | null;
  highest_education_institute: string | null;
  year_of_passing: number | null;
  current_salary: string | null;
  notice_period: string | null;
  raw_metadata: Record<string, any> | null;
  cv_snippet: string | null;
  summary_snippet: string | null;
}

async function hydrateCandidates(rows: BaseCandidateRow[]): Promise<CVRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [docsRes, contactsRes, educationsRes, experiencesRes, skillsRes] =
    await Promise.all([
      dbQuery<{
        candidate_id: string;
        storage_key: string;
        file_name: string;
        mime_type: string;
        file_size_bytes: number;
        checksum_sha256: string;
        processing_status: string;
      }>(
        `SELECT DISTINCT ON (candidate_id)
                candidate_id, storage_key, file_name, mime_type,
                file_size_bytes, checksum_sha256, processing_status
         FROM public.candidate_documents
         WHERE candidate_id = ANY($1::text[]) AND is_active = true
         ORDER BY candidate_id, version_number DESC, created_at DESC`,
        [ids]
      ),
      dbQuery<{
        candidate_id: string;
        type: string;
        value: string;
        is_primary: boolean;
      }>(
        `SELECT candidate_id, type, value, is_primary
         FROM public.candidate_contacts
         WHERE candidate_id = ANY($1::text[])
         ORDER BY is_primary DESC, created_at ASC`,
        [ids]
      ),
      dbQuery<{
        candidate_id: string;
        degree: string;
        degree_name_raw: string | null;
        field_of_study: string | null;
        institution_name: string;
        end_year: number | null;
      }>(
        `SELECT candidate_id, degree, degree_name_raw, field_of_study, institution_name, end_year
         FROM public.candidate_educations
         WHERE candidate_id = ANY($1::text[])
         ORDER BY is_highest DESC, end_year DESC NULLS LAST`,
        [ids]
      ),
      dbQuery<{
        candidate_id: string;
        company_name: string;
        job_title: string;
        start_date: Date | string;
        end_date: Date | string | null;
        is_current: boolean;
      }>(
        `SELECT candidate_id, company_name, job_title, start_date, end_date, is_current
         FROM public.candidate_experiences
         WHERE candidate_id = ANY($1::text[])
         ORDER BY is_current DESC, start_date DESC`,
        [ids]
      ),
      dbQuery<{
        candidate_id: string;
        skill_name: string;
      }>(
        `SELECT cs.candidate_id, s.name AS skill_name
         FROM public.candidate_skills cs
         JOIN public.skills s ON s.id = cs.skill_id
         WHERE cs.candidate_id = ANY($1::text[])`,
        [ids]
      ),
    ]);

  const docByCandidate = new Map<string, typeof docsRes.rows[0]>();
  for (const d of docsRes.rows) {
    docByCandidate.set(d.candidate_id, d);
  }

  const emailByCandidate = new Map<string, string>();
  const phoneByCandidate = new Map<string, string>();
  for (const c of contactsRes.rows) {
    if (c.type === 'EMAIL' && !emailByCandidate.has(c.candidate_id)) {
      emailByCandidate.set(c.candidate_id, c.value);
    } else if (
      (c.type === 'PHONE_MOBILE' || c.type === 'PHONE_WORK' || c.type === 'WHATSAPP') &&
      !phoneByCandidate.has(c.candidate_id)
    ) {
      phoneByCandidate.set(c.candidate_id, c.value);
    }
  }

  const eduByCandidate = new Map<string, CVRecord['education']>();
  for (const e of educationsRes.rows) {
    const arr = eduByCandidate.get(e.candidate_id) || [];
    arr.push({
      degree: e.degree_name_raw || e.degree,
      field: e.field_of_study || undefined,
      institution: e.institution_name,
      year: e.end_year ?? undefined,
    });
    eduByCandidate.set(e.candidate_id, arr);
  }

  const expByCandidate = new Map<string, CVRecord['previous_companies']>();
  for (const ex of experiencesRes.rows) {
    const arr = expByCandidate.get(ex.candidate_id) || [];
    const startYear = new Date(ex.start_date).getUTCFullYear();
    const endLabel = ex.is_current
      ? 'Present'
      : ex.end_date
      ? String(new Date(ex.end_date).getUTCFullYear())
      : '';
    arr.push({
      company: ex.company_name,
      role: ex.job_title,
      duration: endLabel ? `${startYear} - ${endLabel}` : String(startYear),
    });
    expByCandidate.set(ex.candidate_id, arr);
  }

  const skillsByCandidate = new Map<string, string[]>();
  for (const sk of skillsRes.rows) {
    const arr = skillsByCandidate.get(sk.candidate_id) || [];
    arr.push(sk.skill_name);
    skillsByCandidate.set(sk.candidate_id, arr);
  }

  return rows.map((row) => {
    const doc = docByCandidate.get(row.id);
    const meta = row.raw_metadata || {};
    const expYears =
      row.total_experience_months > 0
        ? Math.round((row.total_experience_months / 12) * 10) / 10
        : meta.experience_years ?? 0;

    const mergedSkills = Array.from(
      new Set([
        ...(row.primary_skills_summary || []),
        ...(skillsByCandidate.get(row.id) || []),
      ])
    );

    let educations = eduByCandidate.get(row.id) || [];
    if (
      educations.length === 0 &&
      (row.highest_degree || row.highest_education_institute || row.year_of_passing)
    ) {
      educations = [
        {
          degree: row.highest_degree || undefined,
          institution: row.highest_education_institute || undefined,
          year: row.year_of_passing ?? undefined,
        },
      ];
    }

    let processingStatus: ProcessingStatus;
    if (row.status === 'DEACTIVATED') {
      processingStatus = 'deleted';
    } else if (row.status === 'DUPLICATE_PENDING_REVIEW') {
      processingStatus = 'duplicate';
    } else if (row.status === 'PROCESSING_FAILED') {
      processingStatus = 'failed';
    } else if (doc) {
      processingStatus = mapDbDocStatusToFrontend(doc.processing_status);
    } else if (row.status === 'CV_PROCESSING') {
      processingStatus = 'processing';
    } else {
      processingStatus = 'completed';
    }

    const cvStatus =
      row.status === 'CV_REQUESTED'
        ? 'CV_REQUESTED'
        : row.has_cv
        ? meta.cv_status_label || 'WITH_CV'
        : 'WITHOUT_CV';

    return {
      id: row.id,
      file_storage_path: doc?.storage_key || '',
      original_file_name: doc?.file_name || '',
      mime_type: doc?.mime_type || (row.has_cv ? 'application/pdf' : 'application/octet-stream'),
      file_size_bytes: doc?.file_size_bytes ?? 0,
      full_name: row.full_name,
      designation_original: meta.designation_original || row.current_job_title,
      designation_normalized: row.current_job_title,
      city: row.current_city,
      state_region: row.current_state,
      country: row.current_country,
      experience_years: expYears,
      skills: mergedSkills,
      education: educations,
      current_company: row.current_company,
      previous_companies: expByCandidate.get(row.id) || [],
      extracted_text: row.cv_snippet || meta.raw_text || row.summary || null,
      processing_status: processingStatus,
      processing_error_code: meta.processing_error_code ?? null,
      parser_confidence: meta.parser_confidence || {
        full_name: 0.95,
        designation_normalized: 0.9,
        experience_years: 0.9,
        skills: 0.92,
      },
      source: mapDbSourceToFrontend(row.source_type),
      has_cv: row.has_cv,
      cv_status: cvStatus,
      email: emailByCandidate.get(row.id) || null,
      phone: phoneByCandidate.get(row.id) || null,
      salary: row.current_salary || null,
      notice_period: row.notice_period || null,
      profile_url: row.linkedin_url && /^https?:\/\//i.test(row.linkedin_url) ? row.linkedin_url : null,
      consent_record_id: meta.consent_record_id ?? null,
      content_hash: doc?.checksum_sha256 ?? null,
      organization_id: row.organization_id ?? null,
      uploaded_by: row.uploaded_by ?? null,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
      deleted_at: row.status === 'DEACTIVATED' ? new Date(row.updated_at).toISOString() : null,
    };
  });
}

async function upsertSkillsAndRelations(
  client: PoolClient,
  candidateId: string,
  skills: string[],
  source: string
): Promise<string[]> {
  const cleanSkills = Array.from(
    new Set(skills.map((s) => s.trim()).filter(Boolean))
  ).slice(0, 40);

  await client.query(`DELETE FROM public.candidate_skills WHERE candidate_id = $1`, [
    candidateId,
  ]);

  for (let i = 0; i < cleanSkills.length; i++) {
    const name = cleanSkills[i].slice(0, 100);
    const slug = slugify(name).slice(0, 100);

    let skillId: string | undefined;
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM public.skills WHERE canonical_slug = $1 OR LOWER(name) = LOWER($2) LIMIT 1`,
      [slug, name]
    );
    if (existing.rows[0]) {
      skillId = existing.rows[0].id;
    } else {
      skillId = crypto.randomUUID();
      await client.query(
        `INSERT INTO public.skills (id, name, canonical_slug, aliases, is_verified, created_at)
         VALUES ($1, $2, $3, $4, false, NOW())
         ON CONFLICT (canonical_slug) DO NOTHING`,
        [skillId, name, slug, [name.toLowerCase()]]
      );
      const recheck = await client.query<{ id: string }>(
        `SELECT id FROM public.skills WHERE canonical_slug = $1 LIMIT 1`,
        [slug]
      );
      if (recheck.rows[0]) skillId = recheck.rows[0].id;
    }

    if (skillId) {
      await client.query(
        `INSERT INTO public.candidate_skills (candidate_id, skill_id, proficiency, is_primary, source, created_at)
         VALUES ($1, $2, 'INTERMEDIATE', $3, $4, NOW())
         ON CONFLICT (candidate_id, skill_id) DO NOTHING`,
        [candidateId, skillId, i < 8, source]
      );
    }
  }

  return cleanSkills;
}

async function upsertPrimaryContact(
  client: PoolClient,
  candidateId: string,
  type: 'EMAIL' | 'PHONE_MOBILE',
  value?: string | null
): Promise<void> {
  await client.query(
    `DELETE FROM public.candidate_contacts WHERE candidate_id = $1 AND type = $2 AND is_primary = true`,
    [candidateId, type]
  );

  const trimmed = value?.trim();
  if (!trimmed || trimmed.toLowerCase() === 'hidden') return;

  const normalized =
    type === 'EMAIL'
      ? normalizeEmail(trimmed) || trimmed.toLowerCase()
      : normalizePhone(trimmed) || trimmed.replace(/[^\d+]/g, '') || trimmed.toLowerCase();

  await client.query(
    `INSERT INTO public.candidate_contacts (id, candidate_id, type, value, normalized_value, is_primary, is_verified, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, true, false, NOW(), NOW())`,
    [crypto.randomUUID(), candidateId, type, trimmed.slice(0, 255), normalized.slice(0, 255)]
  );
}

async function syncCandidateFingerprints(
  client: PoolClient,
  candidateId: string,
  input: {
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
  }
): Promise<void> {
  const fps = extractIdentityFingerprints({
    email: input.email,
    phone: input.phone,
    linkedinUrl: input.linkedinUrl,
  });

  for (const fp of fps) {
    await client.query(
      `INSERT INTO public.candidate_identity_fingerprints (
         id, candidate_id, fingerprint_type, fingerprint_value, created_at
       ) VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (fingerprint_type, fingerprint_value) DO NOTHING`,
      [crypto.randomUUID(), candidateId, fp.type, fp.value.slice(0, 255)]
    );
  }

  const slug = normalizeLinkedInSlug(input.linkedinUrl);
  if (slug) {
    await client.query(
      `UPDATE public.candidate_profiles
       SET linkedin_slug = COALESCE(linkedin_slug, $2), updated_at = NOW()
       WHERE candidate_id = $1`,
      [candidateId, slug.slice(0, 100)]
    );
  }
}

async function replaceEducationsAndExperiences(
  client: PoolClient,
  candidateId: string,
  education?: CVRecord['education'],
  experiences?: CVRecord['previous_companies']
): Promise<void> {
  if (education !== undefined) {
    await client.query(`DELETE FROM public.candidate_educations WHERE candidate_id = $1`, [
      candidateId,
    ]);
    for (let i = 0; i < education.length; i++) {
      const ed = education[i];
      if (!ed.degree && !ed.institution && !ed.field) continue;
      const inst = (ed.institution || 'Institution').slice(0, 200);
      const parsedYear =
        typeof ed.year === 'number'
          ? ed.year
          : ed.year
          ? parseInt(String(ed.year), 10) || null
          : null;
      await client.query(
        `INSERT INTO public.candidate_educations
           (id, candidate_id, institution_name, institution_slug, degree, degree_name_raw, field_of_study, end_year, is_highest, created_at)
         VALUES ($1, $2, $3, $4, $5::"DegreeType", $6, $7, $8, $9, NOW())`,
        [
          crypto.randomUUID(),
          candidateId,
          inst,
          slugify(inst).slice(0, 120),
          normalizeDegreeType(ed.degree),
          ed.degree ? String(ed.degree).slice(0, 150) : null,
          ed.field ? String(ed.field).slice(0, 150) : null,
          parsedYear,
          i === 0,
        ]
      );
    }
  }

  if (experiences !== undefined) {
    await client.query(`DELETE FROM public.candidate_experiences WHERE candidate_id = $1`, [
      candidateId,
    ]);
    for (let i = 0; i < experiences.length; i++) {
      const exp = experiences[i];
      if (!exp.company && !exp.role) continue;
      const companyName = (exp.company || 'Employer').slice(0, 180);
      const roleTitle = (exp.role || 'Role').slice(0, 150);
      await client.query(
        `INSERT INTO public.candidate_experiences
           (id, candidate_id, company_name, company_slug, job_title, title_slug, start_date, is_current, description, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW()::date, $7, $8, NOW(), NOW())`,
        [
          crypto.randomUUID(),
          candidateId,
          companyName,
          slugify(companyName).slice(0, 120),
          roleTitle,
          slugify(roleTitle).slice(0, 120),
          (exp.duration || '').toLowerCase().includes('present'),
          exp.duration || null,
        ]
      );
    }
  }
}

// ==============================================================================
// CANDIDATES & CVS REPOSITORY FUNCTIONS (Supabase PostgreSQL)
// ==============================================================================

const BASE_CANDIDATE_SELECT = `
  SELECT
    c.id,
    c.status::text AS status,
    c.source_type::text AS source_type,
    c.has_cv,
    c.total_experience_months,
    c.current_job_title,
    c.current_company,
    c.current_city,
    c.current_state,
    c.current_country,
    c.primary_skills_summary,
    c.organization_id,
    c.uploaded_by,
    c.created_at,
    c.updated_at,
    p.full_name,
    p.summary,
    p.headline,
    p.linkedin_url,
    p.highest_degree::text AS highest_degree,
    p.highest_education_institute,
    p.year_of_passing,
    p.current_salary,
    p.notice_period,
    p.raw_metadata,
    s.cv_snippet,
    s.summary_snippet
  FROM public.candidates c
  LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
  LEFT JOIN public.candidate_search_documents s ON s.candidate_id = c.id
`;

export async function getCVs(params?: {
  query?: string;
  designation?: string;
  city?: string;
  country?: string;
  minExperience?: number;
  maxExperience?: number;
  skills?: string[];
  status?: ProcessingStatus;
  hasCv?: boolean;
  cvStatus?: string;
  limit?: number;
  offset?: number;
  cursor_created_at?: string;
  cursor_id?: string;
}): Promise<{
  data: CVRecord[];
  total: number;
  next_cursor?: { created_at: string; id: string } | null;
  has_more?: boolean;
}> {
  const conditions: string[] = [`c.status NOT IN ('DEACTIVATED', 'MERGED')`];
  const values: any[] = [];
  const addParam = (val: any): string => {
    values.push(val);
    return `$${values.length}`;
  };

  if (params?.query?.trim()) {
    const rawQuery = params.query.trim();
    const qParam = addParam(`%${rawQuery}%`);
    // websearch_to_tsquery handles multi-word phrases and falls back gracefully for
    // unknown terms; uses the GIN search_vector index on candidate_search_documents.
    const tsParam = addParam(rawQuery);
    conditions.push(`(
      COALESCE(p.full_name, '') ILIKE ${qParam}
      OR COALESCE(c.current_job_title, '') ILIKE ${qParam}
      OR COALESCE(c.current_company, '') ILIKE ${qParam}
      OR COALESCE(c.current_city, '') ILIKE ${qParam}
      OR COALESCE(s.cv_snippet, '') ILIKE ${qParam}
      OR COALESCE(p.summary, '') ILIKE ${qParam}
      OR EXISTS (
        SELECT 1 FROM unnest(c.primary_skills_summary) sk WHERE sk ILIKE ${qParam}
      )
      OR (s.search_vector IS NOT NULL AND s.search_vector @@ websearch_to_tsquery('english', ${tsParam}))
    )`);
  }

  if (params?.designation?.trim()) {
    const dParam = addParam(`%${params.designation.trim()}%`);
    conditions.push(`COALESCE(c.current_job_title, '') ILIKE ${dParam}`);
  }

  if (params?.city?.trim()) {
    const cityParam = addParam(`%${params.city.trim()}%`);
    conditions.push(`COALESCE(c.current_city, '') ILIKE ${cityParam}`);
  }

  if (params?.country?.trim()) {
    const countryParam = addParam(`%${params.country.trim()}%`);
    conditions.push(`COALESCE(c.current_country, '') ILIKE ${countryParam}`);
  }

  if (params?.minExperience !== undefined && params.minExperience !== null) {
    const minMonths = addParam(Math.round(params.minExperience * 12));
    conditions.push(`c.total_experience_months >= ${minMonths}`);
  }

  if (params?.maxExperience !== undefined && params.maxExperience !== null) {
    const maxMonths = addParam(Math.round(params.maxExperience * 12));
    conditions.push(`c.total_experience_months <= ${maxMonths}`);
  }

  if (params?.skills && params.skills.length > 0) {
    const lowerSkills = params.skills.map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (lowerSkills.length > 0) {
      const skParam = addParam(lowerSkills);
      // Use GIN && overlap on canonical_skills (lowercase) for index-backed skill filtering.
      // Falls back to primary_skills_summary ILIKE for records without a search document.
      conditions.push(`(
        s.canonical_skills && ${skParam}::text[]
        OR EXISTS (
          SELECT 1 FROM unnest(c.primary_skills_summary) sk
          WHERE LOWER(sk) = ANY(${skParam}::text[])
        )
      )`);
    }
  }

  if (params?.hasCv !== undefined && params.hasCv !== null) {
    const hcParam = addParam(Boolean(params.hasCv));
    conditions.push(`c.has_cv = ${hcParam}`);
  }

  if (params?.cvStatus) {
    const cs = params.cvStatus.toUpperCase();
    if (cs === 'WITH_CV' || cs === 'AVAILABLE_WITH_CV' || cs === 'AVAILABLE') {
      conditions.push(`c.has_cv = true`);
    } else if (cs === 'WITHOUT_CV' || cs === 'NOT_AVAILABLE') {
      conditions.push(`c.has_cv = false`);
    } else if (cs === 'CV_REQUESTED') {
      conditions.push(`c.status = 'CV_REQUESTED'`);
    }
  }

  if (params?.status) {
    if (params.status === 'failed') {
      conditions.push(`(
        c.status = 'PROCESSING_FAILED'
        OR EXISTS (
          SELECT 1 FROM public.candidate_documents d
          WHERE d.candidate_id = c.id AND d.is_active = true AND d.processing_status IN ('FAILED', 'REJECTED_MALICIOUS')
        )
      )`);
    } else if (params.status === 'processing' || params.status === 'queued' || params.status === 'uploaded' || params.status === 'needs_review') {
      const docStatus = mapFrontendDocStatusToDb(params.status);
      const stParam = addParam(docStatus);
      conditions.push(`EXISTS (
        SELECT 1 FROM public.candidate_documents d
        WHERE d.candidate_id = c.id AND d.is_active = true AND d.processing_status::text = ${stParam}
      )`);
    } else if (params.status === 'completed') {
      conditions.push(`(
        c.has_cv = false
        OR c.status IN ('AVAILABLE_WITH_CV', 'IMPORTED_WITHOUT_CV', 'AVAILABLE_WITHOUT_CV', 'CV_REQUESTED')
        OR EXISTS (
          SELECT 1 FROM public.candidate_documents d
          WHERE d.candidate_id = c.id AND d.is_active = true AND d.processing_status IN ('COMPLETED', 'PARSED')
        )
      )`);
    }
  }

  const baseWhere = `WHERE ${conditions.join(' AND ')}`;
  const countRes = await dbQuery<{ total: string }>(
    `SELECT COUNT(*)::text AS total
     FROM public.candidates c
     LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
     LEFT JOIN public.candidate_search_documents s ON s.candidate_id = c.id
     ${baseWhere}`,
    values
  );
  const total = parseInt(countRes.rows[0]?.total || '0', 10);

  const pageValues = [...values];
  const pageConditions = [...conditions];

  if (params?.cursor_created_at && params?.cursor_id) {
    const cDateIdx = `$${pageValues.length + 1}`;
    const cIdIdx = `$${pageValues.length + 2}`;
    pageValues.push(params.cursor_created_at, params.cursor_id);
    pageConditions.push(
      `(c.created_at < ${cDateIdx}::timestamptz OR (c.created_at = ${cDateIdx}::timestamptz AND c.id < ${cIdIdx}))`
    );
  }

  const limit = Math.max(1, Math.min(200, params?.limit ?? 20));
  const offset = params?.cursor_created_at ? 0 : Math.max(0, params?.offset ?? 0);
  const limitPlusOne = limit + 1;

  const limitParam = `$${pageValues.length + 1}`;
  const offsetParam = `$${pageValues.length + 2}`;
  pageValues.push(limitPlusOne, offset);

  const dataRes = await dbQuery<BaseCandidateRow>(
    `${BASE_CANDIDATE_SELECT}
     WHERE ${pageConditions.join(' AND ')}
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    pageValues
  );

  const hasMore = dataRes.rows.length > limit;
  const slicedRows = hasMore ? dataRes.rows.slice(0, limit) : dataRes.rows;
  const hydrated = await hydrateCandidates(slicedRows);
  const lastItem = hydrated[hydrated.length - 1];

  return {
    data: hydrated,
    total,
    next_cursor:
      hasMore && lastItem
        ? { created_at: lastItem.created_at, id: lastItem.id }
        : null,
    has_more: hasMore,
  };
}

export async function getCVById(id: string): Promise<CVRecord | null> {
  if (!id?.trim()) return null;
  const res = await dbQuery<BaseCandidateRow>(
    `${BASE_CANDIDATE_SELECT} WHERE c.id = $1 LIMIT 1`,
    [id.trim()]
  );
  if (!res.rows[0]) return null;
  const hydrated = await hydrateCandidates([res.rows[0]]);
  return hydrated[0] || null;
}

/**
 * Org-scoped variant: returns null when the candidate's organization_id does not
 * match orgId. Records with organization_id = NULL (legacy/pre-migration) are
 * accessible to all authenticated users during the transition period.
 * Platform admins should pass orgId = null to bypass org scoping.
 */
export async function getCVByIdForOrg(id: string, orgId: string | null): Promise<CVRecord | null> {
  if (!id?.trim()) return null;
  if (!orgId) return getCVById(id);
  const res = await dbQuery<BaseCandidateRow>(
    `${BASE_CANDIDATE_SELECT} WHERE c.id = $1 AND (c.organization_id = $2 OR c.organization_id IS NULL) LIMIT 1`,
    [id.trim(), orgId]
  );
  if (!res.rows[0]) return null;
  const hydrated = await hydrateCandidates([res.rows[0]]);
  return hydrated[0] || null;
}

export async function createCV(
  record: Omit<CVRecord, 'id' | 'created_at' | 'updated_at'>,
  opts?: { skipHydrate?: boolean }
): Promise<CVRecord> {
  const candidateId = crypto.randomUUID();
  const fullName = (record.full_name || record.original_file_name || 'Candidate').trim();
  const { firstName, lastName } = splitName(fullName);
  const canonicalSlug = `${slugify(fullName).slice(0, 90)}-${candidateId.slice(0, 8)}`;

  const hasCv =
    record.has_cv !== undefined
      ? Boolean(record.has_cv)
      : Boolean(record.file_storage_path && record.cv_status !== 'WITHOUT_CV' && record.cv_status !== 'NOT_AVAILABLE');

  const sourceDb = mapFrontendSourceToDb(record.source);
  const candidateStatus =
    record.processing_status === 'failed'
      ? 'PROCESSING_FAILED'
      : record.processing_status === 'processing'
      ? 'CV_PROCESSING'
      : record.cv_status === 'CV_REQUESTED'
      ? 'CV_REQUESTED'
      : hasCv
      ? 'AVAILABLE_WITH_CV'
      : sourceDb === 'ADMIN_BULK_CSV_IMPORT'
      ? 'IMPORTED_WITHOUT_CV'
      : 'AVAILABLE_WITHOUT_CV';

  const expMonths = record.experience_years ? Math.max(0, Math.round(record.experience_years * 12)) : 0;
  const designation = record.designation_normalized || record.designation_original || null;
  const cleanSkills = Array.from(new Set((record.skills || []).map((s) => s.trim()).filter(Boolean)));
  const highestEdu = record.education?.[0];
  const qualityScore = computeQualityScore({
    full_name: fullName,
    email: record.email,
    phone: record.phone,
    skills: cleanSkills,
    designation,
    city: record.city,
    has_cv: hasCv,
  });

  const rawMeta = {
    designation_original: record.designation_original || designation,
    parser_confidence: record.parser_confidence || {},
    processing_error_code: record.processing_error_code || null,
    consent_record_id: record.consent_record_id || null,
    cv_status_label: record.cv_status || (hasCv ? 'WITH_CV' : 'WITHOUT_CV'),
    storage_provider: hasCv ? 'r2' : null,
    raw_text: record.extracted_text || null,
  };

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO public.candidates (
         id, canonical_slug, status, source_type, has_cv, total_experience_months,
         current_job_title, current_company, current_city, current_state, current_country,
         country_code, primary_skills_summary, quality_score, is_stale,
         organization_id, uploaded_by, created_at, updated_at
       ) VALUES ($1, $2, $3::"CandidateStatus", $4::"CandidateSourceType", $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, false, $15, $16, NOW(), NOW())`,
      [
        candidateId,
        canonicalSlug,
        candidateStatus,
        sourceDb,
        hasCv,
        expMonths,
        designation ? designation.slice(0, 150) : null,
        record.current_company ? record.current_company.slice(0, 150) : null,
        record.city ? record.city.slice(0, 100) : null,
        record.state_region ? record.state_region.slice(0, 100) : null,
        (record.country || 'India').slice(0, 100),
        (record.country || '').toLowerCase().includes('india') || !record.country ? 'IN' : 'US',
        cleanSkills,
        qualityScore,
        record.organization_id ?? null,
        record.uploaded_by ?? null,
      ]
    );

    const parsedYear =
      typeof highestEdu?.year === 'number'
        ? highestEdu.year
        : highestEdu?.year
        ? parseInt(String(highestEdu.year), 10) || null
        : null;

    await client.query(
      `INSERT INTO public.candidate_profiles (
         candidate_id, first_name, last_name, full_name, summary, headline,
         linkedin_url, highest_degree, highest_education_institute, year_of_passing,
         current_salary, notice_period, raw_metadata, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::"DegreeType", $9, $10, $11, $12, $13::jsonb, NOW(), NOW())`,
      [
        candidateId,
        firstName,
        lastName,
        fullName.slice(0, 200),
        record.extracted_text ? record.extracted_text.slice(0, 2000) : null,
        designation ? `${designation}${record.current_company ? ` at ${record.current_company}` : ''}`.slice(0, 255) : null,
        record.profile_url ? record.profile_url.slice(0, 255) : null,
        highestEdu?.degree ? normalizeDegreeType(highestEdu.degree) : null,
        highestEdu?.institution ? highestEdu.institution.slice(0, 255) : null,
        parsedYear,
        record.salary ? record.salary.slice(0, 100) : null,
        record.notice_period ? record.notice_period.slice(0, 100) : null,
        JSON.stringify(rawMeta),
      ]
    );

    await upsertPrimaryContact(client, candidateId, 'EMAIL', record.email);
    await upsertPrimaryContact(client, candidateId, 'PHONE_MOBILE', record.phone);
    await syncCandidateFingerprints(client, candidateId, {
      email: record.email,
      phone: record.phone,
      linkedinUrl: record.profile_url,
    });
    await upsertSkillsAndRelations(client, candidateId, cleanSkills, record.source || 'ADMIN_IMPORT');
    await replaceEducationsAndExperiences(
      client,
      candidateId,
      record.education || [],
      record.previous_companies || []
    );

    if (record.file_storage_path) {
      await client.query(
        `INSERT INTO public.candidate_documents (
           id, candidate_id, storage_key, file_name, mime_type, file_size_bytes,
           checksum_sha256, version_number, is_active, processing_status, uploaded_by, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, true, $8::"DocumentProcessingStatus", $9, NOW(), NOW())`,
        [
          crypto.randomUUID(),
          candidateId,
          record.file_storage_path.slice(0, 500),
          (record.original_file_name || 'resume.pdf').slice(0, 255),
          (record.mime_type || 'application/pdf').slice(0, 100),
          Math.max(0, Math.round(record.file_size_bytes || 0)),
          (record.content_hash || sha256(candidateId + record.file_storage_path)).slice(0, 64),
          mapFrontendDocStatusToDb(record.processing_status),
          record.uploaded_by ?? null,
        ]
      );
    }

    await client.query(
      `INSERT INTO public.candidate_search_documents (
         candidate_id, canonical_slug, full_name, current_job_title, current_company,
         current_city, current_state, current_country, total_experience_months,
         has_cv, status, quality_score, canonical_skills, summary_snippet, cv_snippet, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::"CandidateStatus", $12, $13, $14, $15, NOW())`,
      [
        candidateId,
        canonicalSlug,
        fullName.slice(0, 200),
        designation ? designation.slice(0, 150) : null,
        record.current_company ? record.current_company.slice(0, 150) : null,
        record.city ? record.city.slice(0, 100) : null,
        record.state_region ? record.state_region.slice(0, 100) : null,
        (record.country || 'India').slice(0, 100),
        expMonths,
        hasCv,
        candidateStatus,
        qualityScore,
        cleanSkills.map((s) => s.toLowerCase()),
        record.extracted_text ? record.extracted_text.slice(0, 500) : null,
        record.extracted_text ? record.extracted_text.slice(0, 12000) : null,
      ]
    );
  });

  await afterIngestionCommit(invalidateSearchCache);
  if (opts?.skipHydrate) {
    // For bulk import where the full record isn't needed, skip the 6-query hydration round-trip.
    return { id: candidateId } as CVRecord;
  }
  const created = await getCVById(candidateId);
  if (!created) throw new Error('Failed to load newly created candidate from Supabase PostgreSQL');
  return created;
}

export async function updateCVMetadata(
  id: string,
  updates: Partial<CVRecord>
): Promise<CVRecord | null> {
  const existing = await getCVById(id);
  if (!existing) return null;

  await withTransaction(async (client) => {
    const mergedName = updates.full_name !== undefined ? updates.full_name : existing.full_name;
    const { firstName, lastName } = splitName(mergedName);
    const mergedTitle =
      updates.designation_normalized !== undefined
        ? updates.designation_normalized
        : updates.designation_original !== undefined
        ? updates.designation_original
        : existing.designation_normalized;
    const mergedCompany =
      updates.current_company !== undefined ? updates.current_company : existing.current_company;
    const mergedCity = updates.city !== undefined ? updates.city : existing.city;
    const mergedState = updates.state_region !== undefined ? updates.state_region : existing.state_region;
    const mergedCountry = updates.country !== undefined ? updates.country : existing.country;
    const mergedExpYears =
      updates.experience_years !== undefined ? updates.experience_years : existing.experience_years;
    const expMonths = mergedExpYears ? Math.max(0, Math.round(mergedExpYears * 12)) : 0;
    const mergedHasCv = updates.has_cv !== undefined ? updates.has_cv : Boolean(existing.has_cv);
    const mergedSkills =
      updates.skills !== undefined
        ? await upsertSkillsAndRelations(client, id, updates.skills, existing.source)
        : existing.skills;

    const existingMetaRes = await client.query<{ raw_metadata: Record<string, any> | null }>(
      `SELECT raw_metadata FROM public.candidate_profiles WHERE candidate_id = $1`,
      [id]
    );
    const nextMeta = {
      ...(existingMetaRes.rows[0]?.raw_metadata || {}),
      ...(updates.designation_original !== undefined ? { designation_original: updates.designation_original } : {}),
      ...(updates.parser_confidence !== undefined ? { parser_confidence: updates.parser_confidence } : {}),
      ...(updates.processing_error_code !== undefined ? { processing_error_code: updates.processing_error_code } : {}),
      ...(updates.extracted_text !== undefined ? { raw_text: updates.extracted_text } : {}),
      ...(updates.cv_status !== undefined ? { cv_status_label: updates.cv_status } : {}),
    };

    const nextStatus =
      updates.processing_status === 'failed'
        ? 'PROCESSING_FAILED'
        : updates.processing_status === 'deleted'
        ? 'DEACTIVATED'
        : updates.cv_status === 'CV_REQUESTED'
        ? 'CV_REQUESTED'
        : mergedHasCv
        ? 'AVAILABLE_WITH_CV'
        : existing.cv_status === 'CV_REQUESTED'
        ? 'CV_REQUESTED'
        : 'AVAILABLE_WITHOUT_CV';

    await client.query(
      `UPDATE public.candidates SET
         status = $2::"CandidateStatus",
         has_cv = $3,
         total_experience_months = $4,
         current_job_title = $5,
         current_company = $6,
         current_city = $7,
         current_state = $8,
         current_country = $9,
         primary_skills_summary = $10,
         updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        nextStatus,
        mergedHasCv,
        expMonths,
        mergedTitle ? mergedTitle.slice(0, 150) : null,
        mergedCompany ? mergedCompany.slice(0, 150) : null,
        mergedCity ? mergedCity.slice(0, 100) : null,
        mergedState ? mergedState.slice(0, 100) : null,
        (mergedCountry || 'India').slice(0, 100),
        mergedSkills,
      ]
    );

    await client.query(
      `UPDATE public.candidate_profiles SET
         first_name = $2,
         last_name = $3,
         full_name = $4,
         summary = COALESCE($5, summary),
         linkedin_url = COALESCE($6, linkedin_url),
         current_salary = COALESCE($7, current_salary),
         notice_period = COALESCE($8, notice_period),
         raw_metadata = $9::jsonb,
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        id,
        firstName,
        lastName,
        (mergedName || 'Candidate').slice(0, 200),
        updates.extracted_text !== undefined ? updates.extracted_text : null,
        updates.profile_url !== undefined ? updates.profile_url : null,
        updates.salary !== undefined ? updates.salary : null,
        updates.notice_period !== undefined ? updates.notice_period : null,
        JSON.stringify(nextMeta),
      ]
    );

    if (updates.email !== undefined) {
      await upsertPrimaryContact(client, id, 'EMAIL', updates.email);
    }
    if (updates.phone !== undefined) {
      await upsertPrimaryContact(client, id, 'PHONE_MOBILE', updates.phone);
    }
    if (
      updates.email !== undefined ||
      updates.phone !== undefined ||
      updates.profile_url !== undefined
    ) {
      await syncCandidateFingerprints(client, id, {
        email: updates.email !== undefined ? updates.email : existing.email,
        phone: updates.phone !== undefined ? updates.phone : existing.phone,
        linkedinUrl: updates.profile_url !== undefined ? updates.profile_url : existing.profile_url,
      });
    }
    if (updates.education !== undefined || updates.previous_companies !== undefined) {
      await replaceEducationsAndExperiences(
        client,
        id,
        updates.education,
        updates.previous_companies
      );
    }

    if (
      updates.processing_status !== undefined ||
      updates.file_storage_path !== undefined ||
      updates.original_file_name !== undefined
    ) {
      const existingDoc = await client.query<{ id: string }>(
        `SELECT id FROM public.candidate_documents WHERE candidate_id = $1 AND is_active = true LIMIT 1`,
        [id]
      );
      if (existingDoc.rows[0]) {
        await client.query(
          `UPDATE public.candidate_documents SET
             storage_key = COALESCE($2, storage_key),
             file_name = COALESCE($3, file_name),
             mime_type = COALESCE($4, mime_type),
             file_size_bytes = COALESCE($5, file_size_bytes),
             checksum_sha256 = COALESCE($6, checksum_sha256),
             processing_status = COALESCE($7::"DocumentProcessingStatus", processing_status),
             updated_at = NOW()
           WHERE id = $1`,
          [
            existingDoc.rows[0].id,
            updates.file_storage_path || null,
            updates.original_file_name || null,
            updates.mime_type || null,
            updates.file_size_bytes ?? null,
            updates.content_hash || null,
            updates.processing_status ? mapFrontendDocStatusToDb(updates.processing_status) : null,
          ]
        );
      } else if (updates.file_storage_path) {
        await client.query(
          `INSERT INTO public.candidate_documents (
             id, candidate_id, storage_key, file_name, mime_type, file_size_bytes,
             checksum_sha256, version_number, is_active, processing_status, created_at, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, true, $8::"DocumentProcessingStatus", NOW(), NOW())`,
          [
            crypto.randomUUID(),
            id,
            updates.file_storage_path.slice(0, 500),
            (updates.original_file_name || 'resume.pdf').slice(0, 255),
            (updates.mime_type || 'application/pdf').slice(0, 100),
            Math.max(0, Math.round(updates.file_size_bytes || 0)),
            (updates.content_hash || sha256(id + updates.file_storage_path)).slice(0, 64),
            mapFrontendDocStatusToDb(updates.processing_status),
          ]
        );
      }
    }

    await client.query(
      `UPDATE public.candidate_search_documents SET
         full_name = $2,
         current_job_title = $3,
         current_company = $4,
         current_city = $5,
         current_state = $6,
         current_country = $7,
         total_experience_months = $8,
         has_cv = $9,
         status = $10::"CandidateStatus",
         canonical_skills = $11,
         cv_snippet = COALESCE($12, cv_snippet),
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        id,
        (mergedName || 'Candidate').slice(0, 200),
        mergedTitle ? mergedTitle.slice(0, 150) : null,
        mergedCompany ? mergedCompany.slice(0, 150) : null,
        mergedCity ? mergedCity.slice(0, 100) : null,
        mergedState ? mergedState.slice(0, 100) : null,
        (mergedCountry || 'India').slice(0, 100),
        expMonths,
        mergedHasCv,
        nextStatus,
        mergedSkills.map((s) => s.toLowerCase()),
        updates.extracted_text !== undefined ? updates.extracted_text : null,
      ]
    );
  });

  await afterIngestionCommit(invalidateSearchCache);
  return getCVById(id);
}

export async function deleteCV(id: string): Promise<boolean> {
  if (!id?.trim()) return false;
  const deleted = await withTransaction(async (client) => {
    const res = await client.query(`DELETE FROM public.candidates WHERE id = $1 RETURNING id`, [
      id.trim(),
    ]);
    return res.rows.length > 0;
  });
  if (deleted) {
    await afterIngestionCommit(invalidateSearchCache);
  }
  return deleted;
}

// ==============================================================================
// DEDUPLICATION, CV VERSIONING & ENRICHMENT (Supabase Indexed Lookups)
// ==============================================================================

export interface DuplicateMatchResult {
  matchType: 'exact_file' | 'strict_identity' | 'soft_name_match';
  matchedBy: 'checksum' | 'email' | 'phone' | 'linkedin' | 'name_anchor';
  candidate: CVRecord;
}

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Multi-layer duplicate detection across checksums, strict contact fingerprints,
 * legacy un-indexed raw CV text, and soft name + anchor collisions.
 */
export async function findDuplicateCandidate(criteria: {
  checksumSha256?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
  fullName?: string | null;
  city?: string | null;
  company?: string | null;
  /**
   * 'phone_only' — used by Excel imports where Phone Number is the strict primary key.
   * Only PHONE_E164 fingerprints are checked; email/linkedin are skipped so two candidates
   * with different phones but the same email remain distinct rows.
   */
  strictMode?: 'phone_only';
}): Promise<DuplicateMatchResult | null> {
  // 1. Exact binary file checksum match
  if (criteria.checksumSha256?.trim()) {
    const docMatch = await dbQuery<{ candidate_id: string }>(
      `SELECT d.candidate_id
       FROM public.candidate_documents d
       JOIN public.candidates c ON c.id = d.candidate_id
       WHERE d.checksum_sha256 = $1
         AND c.status NOT IN ('DEACTIVATED', 'MERGED')
       LIMIT 1`,
      [criteria.checksumSha256.trim()]
    );
    if (docMatch.rows[0]) {
      const candidate = await getCVById(docMatch.rows[0].candidate_id);
      if (candidate) {
        return { matchType: 'exact_file', matchedBy: 'checksum', candidate };
      }
    }
  }

  // 2. Strict identity fingerprints
  // phone_only mode: Excel imports treat Phone as the sole PK — skip email/linkedin
  // so two candidates with different phones but the same email stay as separate rows.
  const normEmail = criteria.strictMode === 'phone_only' ? null : normalizeEmail(criteria.email);
  const normPhone = normalizePhone(criteria.phone);
  const linkedinSlug = criteria.strictMode === 'phone_only' ? null : normalizeLinkedInSlug(criteria.linkedinUrl);

  const checks: Array<{
    fpType: 'EMAIL' | 'PHONE_E164' | 'LINKEDIN_SLUG';
    matchedBy: 'email' | 'phone' | 'linkedin';
    value: string | null;
  }> = [
    { fpType: 'PHONE_E164', matchedBy: 'phone', value: normPhone },
    { fpType: 'EMAIL', matchedBy: 'email', value: normEmail },
    { fpType: 'LINKEDIN_SLUG', matchedBy: 'linkedin', value: linkedinSlug },
  ];

  for (const check of checks) {
    if (!check.value) continue;

    // Indexed lookup on candidate_identity_fingerprints first
    const fpRes = await dbQuery<{ candidate_id: string }>(
      `SELECT fp.candidate_id
       FROM public.candidate_identity_fingerprints fp
       JOIN public.candidates c ON c.id = fp.candidate_id
       WHERE fp.fingerprint_type = $1
         AND fp.fingerprint_value = $2
         AND c.status NOT IN ('DEACTIVATED', 'MERGED')
       LIMIT 1`,
      [check.fpType, check.value]
    );
    if (fpRes.rows[0]) {
      const candidate = await getCVById(fpRes.rows[0].candidate_id);
      if (candidate) {
        return {
          matchType: 'strict_identity',
          matchedBy: check.matchedBy,
          candidate,
        };
      }
    }

    // Fallback scan on candidate_contacts / linkedin_slug / legacy raw text
    if (check.fpType === 'EMAIL') {
      const rawEmail = (criteria.email || '').trim().toLowerCase();
      const contactRes = await dbQuery<{ candidate_id: string }>(
        `SELECT cc.candidate_id
         FROM public.candidate_contacts cc
         JOIN public.candidates c ON c.id = cc.candidate_id
         WHERE cc.type = 'EMAIL'
           AND (cc.normalized_value = $1 OR LOWER(TRIM(cc.value)) = $2)
           AND c.status NOT IN ('DEACTIVATED', 'MERGED')
         LIMIT 1`,
        [check.value, rawEmail]
      );
      if (contactRes.rows[0]) {
        const candidate = await getCVById(contactRes.rows[0].candidate_id);
        if (candidate) {
          return { matchType: 'strict_identity', matchedBy: 'email', candidate };
        }
      }

      const emailVariants = Array.from(new Set([check.value, rawEmail].filter(Boolean))).map(
        escapeRegexLiteral
      );
      if (emailVariants.length > 0) {
        const emailRegex = `(^|[^a-z0-9._%+-])(${emailVariants.join('|')})($|[^a-z0-9._%+-])`;
        const legacyRes = await dbQuery<{ candidate_id: string }>(
          `SELECT p.candidate_id
           FROM public.candidate_profiles p
           JOIN public.candidates c ON c.id = p.candidate_id
           LEFT JOIN public.candidate_search_documents s ON s.candidate_id = p.candidate_id
           WHERE c.status NOT IN ('DEACTIVATED', 'MERGED')
             AND (
               COALESCE(p.raw_metadata->>'raw_text', '') || ' ' || COALESCE(s.cv_snippet, '')
             ) ~* $1
           LIMIT 1`,
          [emailRegex]
        );
        if (legacyRes.rows[0]) {
          const candidate = await getCVById(legacyRes.rows[0].candidate_id);
          if (candidate) {
            return { matchType: 'strict_identity', matchedBy: 'email', candidate };
          }
        }
      }
    } else if (check.fpType === 'PHONE_E164') {
      const digitsOnly = check.value.replace(/[^\d]/g, '');
      const last10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
      const contactRes = await dbQuery<{ candidate_id: string }>(
        `SELECT cc.candidate_id
         FROM public.candidate_contacts cc
         JOIN public.candidates c ON c.id = cc.candidate_id
         WHERE cc.type IN ('PHONE_MOBILE', 'PHONE_WORK', 'WHATSAPP')
           AND (
             cc.normalized_value = $1
             OR RIGHT(REGEXP_REPLACE(cc.value, '[^0-9]', '', 'g'), 10) = $2
           )
           AND c.status NOT IN ('DEACTIVATED', 'MERGED')
         LIMIT 1`,
        [check.value, last10]
      );
      if (contactRes.rows[0]) {
        const candidate = await getCVById(contactRes.rows[0].candidate_id);
        if (candidate) {
          return { matchType: 'strict_identity', matchedBy: 'phone', candidate };
        }
      }

      if (last10.length >= 10) {
        const legacyRes = await dbQuery<{ candidate_id: string }>(
          `SELECT p.candidate_id
           FROM public.candidate_profiles p
           JOIN public.candidates c ON c.id = p.candidate_id
           LEFT JOIN public.candidate_search_documents s ON s.candidate_id = p.candidate_id
           WHERE c.status NOT IN ('DEACTIVATED', 'MERGED')
             AND REGEXP_REPLACE(
               COALESCE(p.raw_metadata->>'raw_text', '') || ' ' || COALESCE(s.cv_snippet, ''),
               '[^0-9]', '', 'g'
             ) LIKE '%' || $1 || '%'
           LIMIT 1`,
          [last10]
        );
        if (legacyRes.rows[0]) {
          const candidate = await getCVById(legacyRes.rows[0].candidate_id);
          if (candidate) {
            return { matchType: 'strict_identity', matchedBy: 'phone', candidate };
          }
        }
      }
    } else if (check.fpType === 'LINKEDIN_SLUG') {
      const liRes = await dbQuery<{ candidate_id: string }>(
        `SELECT p.candidate_id
         FROM public.candidate_profiles p
         JOIN public.candidates c ON c.id = p.candidate_id
         WHERE c.status NOT IN ('DEACTIVATED', 'MERGED')
           AND (LOWER(p.linkedin_slug) = $1 OR LOWER(COALESCE(p.linkedin_url, '')) LIKE '%' || $2 || '%')
         LIMIT 1`,
        [check.value, check.value]
      );
      if (liRes.rows[0]) {
        const candidate = await getCVById(liRes.rows[0].candidate_id);
        if (candidate) {
          return { matchType: 'strict_identity', matchedBy: 'linkedin', candidate };
        }
      }

      if (check.value.length >= 3) {
        const slugRegex = `linkedin\\.com/in/${escapeRegexLiteral(check.value)}($|[^a-z0-9_-])`;
        const legacyRes = await dbQuery<{ candidate_id: string }>(
          `SELECT p.candidate_id
           FROM public.candidate_profiles p
           JOIN public.candidates c ON c.id = p.candidate_id
           LEFT JOIN public.candidate_search_documents s ON s.candidate_id = p.candidate_id
           WHERE c.status NOT IN ('DEACTIVATED', 'MERGED')
             AND (
               COALESCE(p.raw_metadata->>'raw_text', '') || ' ' || COALESCE(s.cv_snippet, '')
             ) ~* $1
           LIMIT 1`,
          [slugRegex]
        );
        if (legacyRes.rows[0]) {
          const candidate = await getCVById(legacyRes.rows[0].candidate_id);
          if (candidate) {
            return { matchType: 'strict_identity', matchedBy: 'linkedin', candidate };
          }
        }
      }
    }
  }

  // 3. Soft identity match — skipped in phone_only mode (Excel imports rely on exact phone)
  if (criteria.strictMode === 'phone_only') return null;

  const soft = buildSoftIdentityKey({
    fullName: criteria.fullName,
    city: criteria.city,
    company: criteria.company,
  });
  if (soft) {
    const anchor = (soft.normalizedCity || criteria.company || '').trim().toLowerCase();
    const hasIncomingStrict = Boolean(normEmail || normPhone || linkedinSlug);
    const softRes = await dbQuery<{ id: string }>(
      `SELECT c.id
       FROM public.candidates c
       JOIN public.candidate_profiles p ON p.candidate_id = c.id
       WHERE c.status NOT IN ('DEACTIVATED', 'MERGED')
         AND TRIM(REGEXP_REPLACE(LOWER(p.full_name), '[^a-z0-9]+', ' ', 'g')) = $1
         AND (
           TRIM(REGEXP_REPLACE(LOWER(SPLIT_PART(COALESCE(c.current_city, ''), ',', 1)), '[^a-z0-9\\s]', '', 'g')) = $2
           OR TRIM(REGEXP_REPLACE(LOWER(COALESCE(c.current_company, '')), '[^a-z0-9\\s]', '', 'g')) = $2
         )
         AND (
           $3::boolean = false
           OR NOT EXISTS (
             SELECT 1
             FROM public.candidate_identity_fingerprints fp
             WHERE fp.candidate_id = c.id
               AND (
                 ($4::text IS NOT NULL AND fp.fingerprint_type = 'EMAIL' AND fp.fingerprint_value <> $4)
                 OR ($5::text IS NOT NULL AND fp.fingerprint_type = 'PHONE_E164' AND fp.fingerprint_value <> $5)
                 OR ($6::text IS NOT NULL AND fp.fingerprint_type = 'LINKEDIN_SLUG' AND fp.fingerprint_value <> $6)
               )
           )
         )
       LIMIT 1`,
      [
        soft.normalizedName,
        anchor,
        hasIncomingStrict,
        normEmail,
        normPhone,
        linkedinSlug,
      ]
    );
    if (softRes.rows[0]) {
      const candidate = await getCVById(softRes.rows[0].id);
      if (candidate) {
        return { matchType: 'soft_name_match', matchedBy: 'name_anchor', candidate };
      }
    }
  }

  return null;
}

/**
 * Flags uncertain soft collisions in `candidate_duplicate_candidates` for Admin review
 * without silently auto-merging two potentially different people.
 */
export async function flagPotentialDuplicateCandidate(
  candidateAId: string,
  candidateBId: string,
  confidenceScore: number,
  matchingSignals: Record<string, any>
): Promise<void> {
  if (!candidateAId || !candidateBId || candidateAId === candidateBId) return;
  const [firstId, secondId] = [candidateAId, candidateBId].sort();
  await dbQuery(
    `INSERT INTO public.candidate_duplicate_candidates (
       id, candidate_a_id, candidate_b_id, confidence_score, matching_signals, status, created_at
     ) VALUES ($1, $2, $3, $4, $5::jsonb, 'PENDING_REVIEW', NOW())
     ON CONFLICT (candidate_a_id, candidate_b_id) DO NOTHING`,
    [
      crypto.randomUUID(),
      firstId,
      secondId,
      Math.max(0, Math.min(100, Math.round(confidenceScore))),
      JSON.stringify(matchingSignals),
    ]
  );
}

/**
 * Attaches a newly uploaded CV document as the next version (`version_number + 1`)
 * on an existing canonical candidate profile instead of creating a duplicate student row.
 */
export async function attachNewCvVersionToCandidate(
  candidateId: string,
  payload: {
    file_storage_path: string;
    original_file_name: string;
    mime_type: string;
    file_size_bytes: number;
    content_hash: string;
    processing_status: ProcessingStatus;
    extracted_text?: string | null;
    designation?: string | null;
    city?: string | null;
    current_company?: string | null;
    experience_years?: number | null;
    skills?: string[];
    education?: CVRecord['education'];
    email?: string | null;
    phone?: string | null;
    profile_url?: string | null;
    uploaded_by?: string | null;
  }
): Promise<{ cv: CVRecord; versionNumber: number }> {
  const versionNumber = await withTransaction(async (client) => {
    const curRes = await client.query<{
      current_job_title: string | null;
      current_company: string | null;
      current_city: string | null;
      total_experience_months: number;
      primary_skills_summary: string[] | null;
      full_name: string | null;
      linkedin_url: string | null;
      summary: string | null;
    }>(
      `SELECT
         c.current_job_title, c.current_company, c.current_city,
         c.total_experience_months, c.primary_skills_summary,
         p.full_name, p.linkedin_url, p.summary
       FROM public.candidates c
       LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
       WHERE c.id = $1
       LIMIT 1 FOR UPDATE OF c`,
      [candidateId]
    );
    const cur = curRes.rows[0];
    if (!cur) {
      throw new Error('Existing candidate not found for CV versioning');
    }

    await client.query(
      `UPDATE public.candidate_documents
       SET is_active = false, updated_at = NOW()
       WHERE candidate_id = $1 AND is_active = true`,
      [candidateId]
    );

    const verRes = await client.query<{ next_ver: number }>(
      `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_ver
       FROM public.candidate_documents WHERE candidate_id = $1`,
      [candidateId]
    );
    const nextVer = verRes.rows[0]?.next_ver ?? 1;

    await client.query(
      `INSERT INTO public.candidate_documents (
         id, candidate_id, storage_key, file_name, mime_type, file_size_bytes,
         checksum_sha256, version_number, is_active, processing_status, uploaded_by, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9::"DocumentProcessingStatus", $10, NOW(), NOW())`,
      [
        crypto.randomUUID(),
        candidateId,
        payload.file_storage_path.slice(0, 500),
        payload.original_file_name.slice(0, 255),
        payload.mime_type.slice(0, 100),
        Math.max(0, Math.round(payload.file_size_bytes || 0)),
        payload.content_hash.slice(0, 64),
        nextVer,
        mapFrontendDocStatusToDb(payload.processing_status),
        payload.uploaded_by ?? null,
      ]
    );

    const mergedSkills = Array.from(
      new Set([
        ...(cur.primary_skills_summary || []),
        ...((payload.skills || []).map((s) => s.trim()).filter(Boolean)),
      ])
    );
    await upsertSkillsAndRelations(client, candidateId, mergedSkills, 'CV_VERSION_MERGE');

    const incomingMonths = payload.experience_years
      ? Math.max(0, Math.round(payload.experience_years * 12))
      : 0;
    const bestMonths = Math.max(cur.total_experience_months || 0, incomingMonths);
    const nextTitle = cur.current_job_title || payload.designation || null;
    const nextCompany = cur.current_company || payload.current_company || null;
    const nextCity = cur.current_city || payload.city || null;
    const nextStatus =
      payload.processing_status === 'failed' ? 'PROCESSING_FAILED' : 'AVAILABLE_WITH_CV';

    await client.query(
      `UPDATE public.candidates SET
         has_cv = true,
         status = $2::"CandidateStatus",
         current_job_title = $3,
         current_company = $4,
         current_city = $5,
         total_experience_months = $6,
         primary_skills_summary = $7,
         updated_at = NOW()
       WHERE id = $1`,
      [
        candidateId,
        nextStatus,
        nextTitle ? nextTitle.slice(0, 150) : null,
        nextCompany ? nextCompany.slice(0, 150) : null,
        nextCity ? nextCity.slice(0, 100) : null,
        bestMonths,
        mergedSkills,
      ]
    );

    await client.query(
      `UPDATE public.candidate_profiles SET
         summary = COALESCE(summary, $2),
         linkedin_url = COALESCE(linkedin_url, $3),
         raw_metadata = COALESCE(raw_metadata, '{}'::jsonb) || $4::jsonb,
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        candidateId,
        payload.extracted_text ? payload.extracted_text.slice(0, 2000) : null,
        payload.profile_url ? payload.profile_url.slice(0, 255) : null,
        JSON.stringify({
          cv_status_label: 'WITH_CV',
          storage_provider: 'r2',
          latest_cv_version: nextVer,
          ...(payload.extracted_text ? { raw_text: payload.extracted_text } : {}),
        }),
      ]
    );

    // Add missing primary contacts without deleting verified existing ones
    const existingContacts = await client.query<{ type: string }>(
      `SELECT type::text FROM public.candidate_contacts WHERE candidate_id = $1`,
      [candidateId]
    );
    const hasEmail = existingContacts.rows.some((r) => r.type === 'EMAIL');
    const hasPhone = existingContacts.rows.some((r) => r.type !== 'EMAIL');
    if (!hasEmail && payload.email) {
      await upsertPrimaryContact(client, candidateId, 'EMAIL', payload.email);
    }
    if (!hasPhone && payload.phone) {
      await upsertPrimaryContact(client, candidateId, 'PHONE_MOBILE', payload.phone);
    }
    await syncCandidateFingerprints(client, candidateId, {
      email: payload.email,
      phone: payload.phone,
      linkedinUrl: payload.profile_url || cur.linkedin_url,
    });

    if (payload.education && payload.education.length > 0) {
      const eduCnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.candidate_educations WHERE candidate_id = $1`,
        [candidateId]
      );
      if (parseInt(eduCnt.rows[0]?.cnt || '0', 10) === 0) {
        await replaceEducationsAndExperiences(client, candidateId, payload.education, undefined);
      }
    }

    await client.query(
      `UPDATE public.candidate_search_documents SET
         has_cv = true,
         status = $2::"CandidateStatus",
         current_job_title = $3,
         current_company = $4,
         current_city = $5,
         total_experience_months = $6,
         canonical_skills = $7,
         cv_snippet = COALESCE($8, cv_snippet),
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        candidateId,
        nextStatus,
        nextTitle ? nextTitle.slice(0, 150) : null,
        nextCompany ? nextCompany.slice(0, 150) : null,
        nextCity ? nextCity.slice(0, 100) : null,
        bestMonths,
        mergedSkills.map((s) => s.toLowerCase()),
        payload.extracted_text ? payload.extracted_text.slice(0, 12000) : null,
      ]
    );

    await client.query(
      `UPDATE public.candidate_cv_requests
       SET status = 'UPLOADED', uploaded_at = COALESCE(uploaded_at, NOW())
       WHERE candidate_id = $1 AND uploaded_at IS NULL AND cancelled_at IS NULL`,
      [candidateId]
    );

    return nextVer;
  });

  await afterIngestionCommit(invalidateSearchCache);
  const cv = await getCVById(candidateId);
  if (!cv) throw new Error('Failed to load versioned candidate');
  return { cv, versionNumber };
}

/**
 * Fills only blank/missing attributes on an existing candidate profile (used by Excel `UPDATE_BLANK_FIELDS`).
 */
export async function enrichExistingCandidateBlankFields(
  candidateId: string,
  incoming: {
    designation?: string | null;
    current_company?: string | null;
    city?: string | null;
    state_region?: string | null;
    experience_years?: number | null;
    skills?: string[];
    email?: string | null;
    phone?: string | null;
    salary?: string | null;
    notice_period?: string | null;
    profile_url?: string | null;
    education?: CVRecord['education'];
  }
): Promise<{ cv: CVRecord; updatedFields: string[] }> {
  const updatedFields: string[] = [];

  await withTransaction(async (client) => {
    const curRes = await client.query<{
      current_job_title: string | null;
      current_company: string | null;
      current_city: string | null;
      current_state: string | null;
      total_experience_months: number;
      primary_skills_summary: string[] | null;
      linkedin_url: string | null;
      current_salary: string | null;
      notice_period: string | null;
      highest_degree: string | null;
      highest_education_institute: string | null;
      year_of_passing: number | null;
    }>(
      `SELECT
         c.current_job_title, c.current_company, c.current_city, c.current_state,
         c.total_experience_months, c.primary_skills_summary,
         p.linkedin_url, p.current_salary, p.notice_period,
         p.highest_degree::text AS highest_degree, p.highest_education_institute, p.year_of_passing
       FROM public.candidates c
       LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
       WHERE c.id = $1
       LIMIT 1`,
      [candidateId]
    );
    const cur = curRes.rows[0];
    if (!cur) throw new Error('Candidate not found for blank-field enrichment');

    const incomingMonths = incoming.experience_years
      ? Math.max(0, Math.round(incoming.experience_years * 12))
      : 0;
    const nextTitle =
      cur.current_job_title && cur.current_job_title !== 'Professional'
        ? cur.current_job_title
        : incoming.designation || cur.current_job_title;
    if (!cur.current_job_title && incoming.designation) updatedFields.push('designation');

    const nextCompany = cur.current_company || incoming.current_company || null;
    if (!cur.current_company && incoming.current_company) updatedFields.push('current_company');

    const nextCity = cur.current_city || incoming.city || null;
    if (!cur.current_city && incoming.city) updatedFields.push('city');

    const nextState = cur.current_state || incoming.state_region || null;
    if (!cur.current_state && incoming.state_region) updatedFields.push('state');

    const nextMonths = cur.total_experience_months > 0 ? cur.total_experience_months : incomingMonths;
    if (cur.total_experience_months === 0 && incomingMonths > 0) updatedFields.push('experience');

    const existingLower = new Set((cur.primary_skills_summary || []).map((s) => s.toLowerCase()));
    const newSkills = (incoming.skills || []).map((s) => s.trim()).filter((s) => s && !existingLower.has(s.toLowerCase()));
    const mergedSkills = [...(cur.primary_skills_summary || []), ...newSkills];
    if (newSkills.length > 0) {
      updatedFields.push('skills');
      await upsertSkillsAndRelations(client, candidateId, mergedSkills, 'EXCEL_ENRICH');
    }

    await client.query(
      `UPDATE public.candidates SET
         current_job_title = $2,
         current_company = $3,
         current_city = $4,
         current_state = $5,
         total_experience_months = $6,
         primary_skills_summary = $7,
         updated_at = NOW()
       WHERE id = $1`,
      [candidateId, nextTitle, nextCompany, nextCity, nextState, nextMonths, mergedSkills]
    );

    if (!cur.current_salary && incoming.salary) updatedFields.push('salary');
    if (!cur.notice_period && incoming.notice_period) updatedFields.push('notice_period');
    if (!cur.linkedin_url && incoming.profile_url) updatedFields.push('profile_url');

    const topEdu = incoming.education?.[0];
    const parsedYear =
      typeof topEdu?.year === 'number'
        ? topEdu.year
        : topEdu?.year
        ? parseInt(String(topEdu.year), 10) || null
        : null;

    await client.query(
      `UPDATE public.candidate_profiles SET
         current_salary = COALESCE(NULLIF(current_salary, ''), $2),
         notice_period = COALESCE(NULLIF(notice_period, ''), $3),
         linkedin_url = COALESCE(NULLIF(linkedin_url, ''), $4),
         highest_degree = COALESCE(highest_degree, $5::"DegreeType"),
         highest_education_institute = COALESCE(NULLIF(highest_education_institute, ''), $6),
         year_of_passing = COALESCE(year_of_passing, $7),
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        candidateId,
        incoming.salary || null,
        incoming.notice_period || null,
        incoming.profile_url || null,
        topEdu?.degree ? normalizeDegreeType(topEdu.degree) : null,
        topEdu?.institution || null,
        parsedYear,
      ]
    );

    const existingContacts = await client.query<{ type: string }>(
      `SELECT type::text FROM public.candidate_contacts WHERE candidate_id = $1`,
      [candidateId]
    );
    const hasEmail = existingContacts.rows.some((r) => r.type === 'EMAIL');
    const hasPhone = existingContacts.rows.some((r) => r.type !== 'EMAIL');
    if (!hasEmail && incoming.email) {
      await upsertPrimaryContact(client, candidateId, 'EMAIL', incoming.email);
      updatedFields.push('email');
    }
    if (!hasPhone && incoming.phone) {
      await upsertPrimaryContact(client, candidateId, 'PHONE_MOBILE', incoming.phone);
      updatedFields.push('phone');
    }

    await syncCandidateFingerprints(client, candidateId, {
      email: incoming.email,
      phone: incoming.phone,
      linkedinUrl: incoming.profile_url || cur.linkedin_url,
    });

    if (incoming.education && incoming.education.length > 0) {
      const eduCnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.candidate_educations WHERE candidate_id = $1`,
        [candidateId]
      );
      if (parseInt(eduCnt.rows[0]?.cnt || '0', 10) === 0) {
        await replaceEducationsAndExperiences(client, candidateId, incoming.education, undefined);
        updatedFields.push('education');
      }
    }

    await client.query(
      `UPDATE public.candidate_search_documents SET
         current_job_title = $2,
         current_company = $3,
         current_city = $4,
         current_state = $5,
         total_experience_months = $6,
         canonical_skills = $7,
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        candidateId,
        nextTitle,
        nextCompany,
        nextCity,
        nextState,
        nextMonths,
        mergedSkills.map((s) => s.toLowerCase()),
      ]
    );
  });

  if (updatedFields.length > 0) {
    await afterIngestionCommit(invalidateSearchCache);
  }
  const cv = await getCVById(candidateId);
  if (!cv) throw new Error('Failed to load enriched candidate');
  return { cv, updatedFields };
}

/**
 * Records Excel batch import audit job & per-row outcomes in Supabase (`import_jobs` + `import_records`).
 */
export async function recordImportJobSummary(params: {
  jobId?: string;
  summary?: Record<string, unknown>;
  sourceType?: string;
  originalFilename: string;
  dedupStrategy: string;
  createdByUserId?: string;
  totalRows: number;
  successfulRows: number;
  duplicateRows: number;
  skippedRows: number;
  failedRows: number;
  rows: Array<{
    rowNumber: number;
    rawPayload: any;
    status: string;
    candidateId?: string | null;
    errorMessage?: string | null;
  }>;
}): Promise<string | null> {
  try {
    const userId = await resolveUserId(params.createdByUserId);
    if (!userId) {
      if (params.jobId) throw new Error('Import requires an active user');
      return null;
    }

    const jobId = params.jobId || crypto.randomUUID();
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO public.import_jobs (
           id, source_type, original_filename, storage_path, status,
           total_rows, processed_rows, successful_rows, failed_rows,
           duplicate_rows, skipped_rows, dedup_strategy, created_by_id,
           created_at, started_at, completed_at
         ) VALUES ($1, $2, $3, $4, 'COMPLETED', $5, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW(), NOW())`,
        [
          jobId,
          params.sourceType || 'EXCEL_UPLOAD',
          params.originalFilename.slice(0, 255),
          'supabase://excel-batch-import',
          params.totalRows,
          params.successfulRows,
          params.failedRows,
          params.duplicateRows,
          params.skippedRows,
          params.dedupStrategy.slice(0, 50),
          userId,
        ]
      );

      if (params.summary) await client.query('UPDATE public.import_jobs SET validation_summary = $2::jsonb WHERE id = $1', [jobId, JSON.stringify(params.summary)]);
      if (params.rows.length > 0) {
        // Batch all audit rows in one INSERT instead of N sequential round-trips
        const vals: unknown[] = [];
        const placeholders = params.rows.map((r, i) => {
          const base = i * 7;
          vals.push(
            crypto.randomUUID(),
            jobId,
            r.rowNumber,
            JSON.stringify(r.rawPayload || {}),
            r.status.slice(0, 40),
            r.candidateId || null,
            r.errorMessage || null
          );
          return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}::jsonb, $${base + 5}, $${base + 6}, $${base + 7}, NOW())`;
        });
        await client.query(
          `INSERT INTO public.import_records (id, import_job_id, row_number, raw_payload, status, candidate_id, error_message, created_at) VALUES ${placeholders.join(', ')}`,
          vals
        );
      }
    });
    return jobId;
  } catch (err) {
    if (params.jobId) throw err;
    console.warn('Skipped import_jobs logging:', err);
    return null;
  }
}

// ==============================================================================
// RECRUITER & ORGANIZATION NOTES (Supabase `candidate_notes`)
// ==============================================================================

const NOTE_SELECT = `
  SELECT
    n.id,
    n.candidate_id AS cv_id,
    n.author_id AS author_user_id,
    COALESCE(n.organization_id, '') AS company_id,
    COALESCE(u.display_name, 'Recruiter') AS author_name,
    u.email AS author_email,
    COALESCE(om.role::text, CASE WHEN u.account_type = 'PLATFORM_ADMIN' THEN 'ORG_ADMIN' ELSE 'ORG_RECRUITER' END) AS author_role,
    n.content AS note_text,
    COALESCE(n.tags, '{}') AS tags,
    p.full_name AS candidate_name,
    c.current_job_title AS candidate_role,
    c.current_company AS candidate_company,
    c.current_city AS candidate_city,
    n.created_at,
    n.updated_at
  FROM public.candidate_notes n
  LEFT JOIN public.users u ON u.id = n.author_id
  LEFT JOIN public.organization_memberships om
    ON om.user_id = n.author_id AND om.organization_id = n.organization_id
  LEFT JOIN public.candidates c ON c.id = n.candidate_id
  LEFT JOIN public.candidate_profiles p ON p.candidate_id = n.candidate_id
`;

function mapNoteRow(r: any): RecruiterNote {
  return {
    id: r.id,
    cv_id: r.cv_id,
    author_user_id: r.author_user_id,
    company_id: r.company_id,
    author_name: r.author_name || 'Recruiter',
    author_email: r.author_email || undefined,
    author_role: r.author_role || 'ORG_RECRUITER',
    note_text: r.note_text,
    tags: Array.isArray(r.tags) ? r.tags : [],
    candidate_name: r.candidate_name || 'Candidate',
    candidate_role: r.candidate_role || undefined,
    candidate_company: r.candidate_company || undefined,
    candidate_city: r.candidate_city || undefined,
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export async function getNotesForCV(
  cvId: string,
  companyId: string,
  userId?: string
): Promise<RecruiterNote[]> {
  const orgId = await resolveOrganizationId(companyId);
  const res = await dbQuery(
    `${NOTE_SELECT}
     WHERE n.candidate_id = $1
       AND (n.organization_id IS NOT DISTINCT FROM $2 AND (n.author_id = $3 OR ($2::text IS NOT NULL AND n.visibility = 'TEAM')))
     ORDER BY n.created_at DESC`,
    [cvId, orgId, userId]
  );
  return res.rows.map(mapNoteRow);
}

export async function getAllNotesForCompany(
  companyId: string,
  filter?: {
    authorId?: string;
    tag?: string;
    search?: string;
    cvId?: string;
  }
): Promise<RecruiterNote[]> {
  const orgId = await resolveOrganizationId(companyId);
  const conditions: string[] = [];
  const params: any[] = [];
  const addP = (v: any) => {
    params.push(v);
    return `$${params.length}`;
  };

  if (!orgId) return [];
  conditions.push(`n.organization_id = ${addP(orgId)} AND n.visibility = 'TEAM'`);

  if (filter?.authorId && filter.authorId !== 'all') {
    const p = addP(filter.authorId);
    conditions.push(`n.author_id = ${p}`);
  }

  if (filter?.cvId) {
    const p = addP(filter.cvId);
    conditions.push(`n.candidate_id = ${p}`);
  }

  if (filter?.tag) {
    const p = addP(filter.tag);
    conditions.push(`${p} = ANY(n.tags)`);
  }

  if (filter?.search?.trim()) {
    const p = addP(`%${filter.search.trim()}%`);
    conditions.push(`(
      n.content ILIKE ${p}
      OR COALESCE(p.full_name, '') ILIKE ${p}
      OR COALESCE(u.display_name, '') ILIKE ${p}
      OR EXISTS (SELECT 1 FROM unnest(n.tags) t WHERE t ILIKE ${p})
    )`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await dbQuery(`${NOTE_SELECT} ${whereSql} ORDER BY n.created_at DESC`, params);
  return res.rows.map(mapNoteRow);
}

export async function getNoteById(
  noteId: string,
  companyId: string,
  userId?: string
): Promise<RecruiterNote | null> {
  const orgId = await resolveOrganizationId(companyId);
  const res = await dbQuery(
    `${NOTE_SELECT}
     WHERE n.id = $1
       AND (n.organization_id IS NOT DISTINCT FROM $2 AND (n.author_id = $3 OR ($2::text IS NOT NULL AND n.visibility = 'TEAM')))
     LIMIT 1`,
    [noteId, orgId, userId]
  );
  return res.rows[0] ? mapNoteRow(res.rows[0]) : null;
}

export async function addRecruiterNote(
  note: Omit<RecruiterNote, 'id' | 'created_at' | 'updated_at'>
): Promise<RecruiterNote> {
  const orgId = await resolveOrganizationId(note.company_id);
  const authorId = await resolveUserId(note.author_user_id);
  if (!authorId) {
    throw new Error('No active user account found in Supabase to author this note');
  }

  const noteId = crypto.randomUUID();
  await dbQuery(
    `INSERT INTO public.candidate_notes (
       id, candidate_id, author_id, organization_id, visibility, content, tags, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, 'TEAM', $5, $6, NOW(), NOW())`,
    [noteId, note.cv_id, authorId, orgId, note.note_text.trim(), note.tags || []]
  );

  const created = await getNoteById(noteId, orgId || '', authorId);
  if (!created) throw new Error('Failed to load newly created note');
  return created;
}

export async function updateRecruiterNote(
  noteId: string,
  companyId: string,
  updates: { note_text?: string; tags?: string[] }
): Promise<RecruiterNote | null> {
  const orgId = await resolveOrganizationId(companyId);
  const res = await dbQuery<{ id: string }>(
    `UPDATE public.candidate_notes SET
       content = COALESCE($3, content),
       tags = COALESCE($4, tags),
       updated_at = NOW()
     WHERE id = $1
       AND organization_id = $2 AND visibility = 'TEAM'
     RETURNING id`,
    [
      noteId,
      orgId,
      updates.note_text !== undefined ? updates.note_text.trim() : null,
      updates.tags !== undefined ? updates.tags : null,
    ]
  );
  if (!res.rows[0]) return null;
  return getNoteById(noteId, orgId || '');
}

export async function deleteRecruiterNote(
  noteId: string,
  companyId: string,
  authorId?: string
): Promise<boolean> {
  const orgId = await resolveOrganizationId(companyId);
  const res = await dbQuery<{ id: string }>(
    `DELETE FROM public.candidate_notes
     WHERE id = $1
       AND (organization_id IS NOT DISTINCT FROM $2 AND (author_id = $3 OR ($3::text IS NULL AND organization_id = $2 AND visibility = 'TEAM')))
     RETURNING id`,
    [noteId, orgId, authorId || null]
  );
  return res.rows.length > 0;
}

// ==============================================================================
// ORGANIZATION MEMBERS & EMPLOYEE ID MANAGEMENT (Supabase `organization_memberships`)
// ==============================================================================

export async function getCompanyMembers(
  companyId: string
): Promise<(OrganizationMember & { notes_count: number })[]> {
  const orgId = await resolveOrganizationId(companyId);
  if (!orgId) return [];

  const res = await dbQuery<{
    id: string;
    user_id: string;
    organization_id: string;
    role: 'ORG_ADMIN' | 'ORG_RECRUITER';
    status: 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REMOVED';
    employee_id: string | null;
    department: string | null;
    job_title: string | null;
    joined_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
    display_name: string;
    email: string;
    notes_count: string;
  }>(
    `SELECT
       om.id,
       om.user_id,
       om.organization_id,
       om.role::text AS role,
       om.status::text AS status,
       om.employee_id,
       om.department,
       om.job_title,
       om.joined_at,
       om.created_at,
       om.updated_at,
       u.display_name,
       u.email,
       (
         SELECT COUNT(*)::text FROM public.candidate_notes cn
         WHERE cn.author_id = om.user_id AND cn.organization_id = om.organization_id
       ) AS notes_count
     FROM public.organization_memberships om
     JOIN public.users u ON u.id = om.user_id
     WHERE om.organization_id = $1 AND om.status != 'REMOVED'
     ORDER BY om.created_at DESC`,
    [orgId]
  );

  return res.rows.map((r, idx) => ({
    id: r.id,
    employee_id: r.employee_id || `EMP-${1001 + idx}`,
    user_id: r.user_id,
    company_id: r.organization_id,
    display_name: r.display_name,
    email: r.email,
    department: r.department || 'Talent Acquisition',
    job_title:
      r.job_title ||
      (r.role === 'ORG_ADMIN' ? 'Organization Admin' : 'Recruitment Specialist'),
    role: r.role === 'ORG_ADMIN' ? 'ORG_ADMIN' : 'ORG_RECRUITER',
    status: r.status,
    joined_at: new Date(r.joined_at || r.created_at).toISOString(),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
    notes_count: parseInt(r.notes_count || '0', 10),
  }));
}

export async function createCompanyMember(
  companyId: string,
  data: {
    employee_id?: string;
    display_name: string;
    email: string;
    department?: string;
    job_title?: string;
    role: 'ORG_ADMIN' | 'ORG_RECRUITER';
    status?: 'ACTIVE' | 'SUSPENDED';
  }
): Promise<OrganizationMember> {
  const orgId = await resolveOrganizationId(companyId);
  if (!orgId) {
    throw new Error('Organization not found in Supabase PostgreSQL');
  }

  return withTransaction(async (client) => {
    const email = data.email.trim().toLowerCase();
    const displayName = data.display_name.trim();

    let userId: string;
    const existingUser = await client.query<{ id: string }>(
      `SELECT id FROM public.users WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    );

    if (existingUser.rows[0]) {
      userId = existingUser.rows[0].id;
    } else {
      userId = crypto.randomUUID();
      const lockedHash = `!INVITED_${crypto.randomBytes(24).toString('hex')}`;
      await client.query(
        `INSERT INTO public.users (
           id, email, password_hash, display_name, account_type, status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, 'ORGANIZATION', 'ACTIVE', NOW(), NOW())`,
        [userId, email, lockedHash, displayName]
      );
    }

    let employeeId = data.employee_id?.trim().toUpperCase();
    if (!employeeId) {
      const empCount = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.organization_memberships WHERE organization_id = $1`,
        [orgId]
      );
      employeeId = `EMP-${1001 + parseInt(empCount.rows[0]?.cnt || '0', 10)}`;
    }

    const memberId = crypto.randomUUID();
    const role = data.role === 'ORG_ADMIN' ? 'ORG_ADMIN' : 'ORG_RECRUITER';
    const status = 'INVITED';
    const department = data.department?.trim() || 'Talent Acquisition';
    const jobTitle =
      data.job_title?.trim() ||
      (role === 'ORG_ADMIN' ? 'Talent Manager' : 'Recruitment Specialist');

    const upsertRes = await client.query<{
      id: string;
      joined_at: Date;
      created_at: Date;
      updated_at: Date;
    }>(
      `INSERT INTO public.organization_memberships (
         id, user_id, organization_id, role, status, employee_id, department, job_title, joined_at, created_at, updated_at
       ) VALUES ($1, $2, $3, $4::"MembershipRole", $5::"MembershipStatus", $6, $7, $8, NOW(), NOW(), NOW())
       ON CONFLICT (user_id, organization_id) DO UPDATE SET
         role = EXCLUDED.role,
         status = EXCLUDED.status,
         employee_id = COALESCE(EXCLUDED.employee_id, public.organization_memberships.employee_id),
         department = COALESCE(EXCLUDED.department, public.organization_memberships.department),
         job_title = COALESCE(EXCLUDED.job_title, public.organization_memberships.job_title),
         removed_at = NULL,
         updated_at = NOW()
       RETURNING id, joined_at, created_at, updated_at`,
      [memberId, userId, orgId, role, status, employeeId, department, jobTitle]
    );

    const row = upsertRes.rows[0];
    return {
      id: row.id,
      employee_id: employeeId,
      user_id: userId,
      company_id: orgId,
      display_name: displayName,
      email,
      department,
      job_title: jobTitle,
      role,
      status,
      joined_at: new Date(row.joined_at || row.created_at).toISOString(),
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  });
}

async function mayManageMember(client: PoolClient, orgId: string, actorId: string, memberId: string) {
  await client.query('SELECT id FROM public.organizations WHERE id = $1 FOR UPDATE', [orgId]);
  const authorized = await client.query(
    `SELECT target.id FROM public.organization_memberships actor
      JOIN public.organization_memberships target ON target.organization_id = actor.organization_id
      WHERE actor.organization_id = $1 AND actor.user_id = $2 AND target.id = $3
        AND actor.status = 'ACTIVE' AND actor.role = 'ORG_ADMIN' AND target.user_id <> actor.user_id`,
    [orgId, actorId, memberId]
  );
  return authorized.rows.length === 1;
}

export async function updateCompanyMember(
  companyId: string,
  memberId: string,
  actorId: string,
  updates: Partial<OrganizationMember>
): Promise<OrganizationMember | null> {
  const orgId = await resolveOrganizationId(companyId);
  if (!orgId) return null;

  const authorized = await withTransaction(async (client) => {
    if (!await mayManageMember(client, orgId, actorId, memberId)) return false;
    const memberRes = await client.query<{ user_id: string }>(
      `UPDATE public.organization_memberships SET
         employee_id = COALESCE($3, employee_id),
         department = COALESCE($4, department),
         job_title = COALESCE($5, job_title),
         role = COALESCE($6::"MembershipRole", role),
         status = CASE WHEN status = 'INVITED' THEN status ELSE COALESCE($7::"MembershipStatus", status) END,
         updated_at = NOW()
       WHERE id = $1 AND organization_id = $2
       RETURNING user_id`,
      [
        memberId,
        orgId,
        updates.employee_id ? updates.employee_id.toUpperCase() : null,
        updates.department ?? null,
        updates.job_title ?? null,
        updates.role ?? null,
        updates.status ?? null,
      ]
    );

    if (memberRes.rows[0] && updates.display_name) {
      await client.query(
        `UPDATE public.users SET display_name = $2, updated_at = NOW() WHERE id = $1 AND password_hash LIKE '!INVITED\_%' AND email_verified_at IS NULL`,
        [memberRes.rows[0].user_id, updates.display_name.trim()]
      );
    }
    return true;
  });
  if (!authorized) return null;

  const members = await getCompanyMembers(orgId);
  return members.find((m) => m.id === memberId) || null;
}

export async function removeCompanyMember(
  companyId: string,
  memberId: string,
  actorId: string,
  purgeNotes = false
): Promise<boolean> {
  const orgId = await resolveOrganizationId(companyId);
  if (!orgId) return false;

  return withTransaction(async (client) => {
    if (!await mayManageMember(client, orgId, actorId, memberId)) return false;
    const removed = await client.query<{ user_id: string }>(
      'DELETE FROM public.organization_memberships WHERE id = $1 AND organization_id = $2 RETURNING user_id',
      [memberId, orgId]
    );
    if (!removed.rows[0]) return false;
    await client.query(
      "UPDATE public.invitations SET status = 'REVOKED' WHERE organization_id = $1 AND email = (SELECT email FROM public.users WHERE id = $2) AND status IN ('PENDING','ACCEPTED')",
      [orgId, removed.rows[0].user_id]
    );
    if (purgeNotes) await client.query(
      'DELETE FROM public.candidate_notes WHERE author_id = $1 AND organization_id = $2',
      [removed.rows[0].user_id, orgId]
    );
    return true;
  });
}

export async function deleteNotesByAuthor(
  companyId: string,
  authorUserIds: string[]
): Promise<number> {
  const orgId = await resolveOrganizationId(companyId);
  const cleanIds = authorUserIds.filter(Boolean);
  if (cleanIds.length === 0) return 0;

  const res = await dbQuery<{ id: string }>(
    `DELETE FROM public.candidate_notes
     WHERE author_id = ANY($1::text[])
       AND organization_id = $2
     RETURNING id`,
    [cleanIds, orgId]
  );
  return res.rows.length;
}

export async function getOrganizationDashboardMetrics(
  companyId: string,
  currentUserId?: string
) {
  const orgId = await resolveOrganizationId(companyId);
  const [members, notes] = await Promise.all([
    orgId ? getCompanyMembers(orgId) : Promise.resolve([]),
    orgId ? getAllNotesForCompany(orgId) : Promise.resolve([]),
  ]);

  const uniqueCandidatesEvaluated = new Set(notes.map((n) => n.cv_id)).size;
  const resolvedUid = await resolveUserId(currentUserId);
  const notesByCurrentUser = notes.filter(
    (n) => (resolvedUid && n.author_user_id === resolvedUid) || n.author_role === 'ORG_ADMIN'
  ).length;

  return {
    totalMembers: members.filter((m) => m.status === 'ACTIVE').length,
    totalNotes: notes.length,
    notesByMe: notesByCurrentUser,
    candidatesEvaluated: uniqueCandidatesEvaluated,
    recentNotes: notes.slice(0, 5),
    recentMembers: members.slice(0, 4),
  };
}

// ==============================================================================
// AUDIT LOGGING (Supabase `audit_logs`)
// ==============================================================================

export async function logCVAccess(
  log: Omit<CVAccessLog, 'id' | 'created_at'>
): Promise<void> {
  try {
    const orgId = await resolveOrganizationId(log.company_id);
    const actorId = isUuid(log.user_id) ? await resolveUserId(log.user_id) : null;
    const actionName = log.action === 'download' ? 'CV_DOWNLOAD' : 'CV_VIEW';

    await dbQuery(
      `INSERT INTO public.audit_logs (
         id, actor_id, actor_type, action, resource_type, resource_id, organization_id, metadata, created_at
       ) VALUES ($1, $2, 'USER', $3, 'CANDIDATE', $4, $5, $6::jsonb, NOW())`,
      [
        crypto.randomUUID(),
        actorId,
        actionName,
        log.cv_id,
        orgId,
        JSON.stringify({
          action: log.action,
          raw_user_id: log.user_id,
          raw_company_id: log.company_id,
        }),
      ]
    );
  } catch (err) {
    console.warn('Audit log insert skipped:', err);
  }
}

export async function getAccessLogs(limit = 50): Promise<AccessLogViewRow[]> {
  const res = await dbQuery<{
    id: string;
    resource_id: string | null;
    actor_id: string | null;
    organization_id: string | null;
    action: string;
    metadata: Record<string, any> | null;
    created_at: Date | string;
    actor_name: string | null;
    actor_email: string | null;
    organization_name: string | null;
    candidate_name: string | null;
  }>(
    `SELECT
       a.id,
       a.resource_id,
       a.actor_id,
       a.organization_id,
       a.action,
       a.metadata,
       a.created_at,
       u.display_name AS actor_name,
       u.email AS actor_email,
       o.name AS organization_name,
       p.full_name AS candidate_name
     FROM public.audit_logs a
     LEFT JOIN public.users u ON u.id = a.actor_id
     LEFT JOIN public.organizations o ON o.id = a.organization_id
     LEFT JOIN public.candidate_profiles p ON p.candidate_id = a.resource_id
     WHERE a.action IN ('CV_VIEW', 'CV_DOWNLOAD', 'CV_REQUESTED', 'CV_UPLOADED')
     ORDER BY a.created_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(200, limit))]
  );

  return res.rows.map((r) => ({
    id: r.id,
    cv_id: r.resource_id || '',
    user_id: r.actor_id || r.metadata?.raw_user_id || 'system',
    company_id: r.organization_id || r.metadata?.raw_company_id || '',
    action: r.action === 'CV_DOWNLOAD' || r.metadata?.action === 'download' ? 'download' : 'view',
    created_at: new Date(r.created_at).toISOString(),
    actor_name: r.actor_name,
    actor_email: r.actor_email,
    organization_name: r.organization_name,
    candidate_name: r.candidate_name,
  }));
}

// ==============================================================================
// CV REQUEST WORKFLOW (Supabase `candidate_cv_requests`)
// ==============================================================================

const inFlightServerCvRequests = new Map<
  string,
  Promise<{
    success: boolean;
    token: string;
    uploadUrl: string;
    expiresAt: string;
    candidateName: string;
  }>
>();

export async function requestCv(
  candidateId: string,
  requesterUserId?: string,
  organizationId?: string
): Promise<{
  success: boolean;
  token: string;
  uploadUrl: string;
  expiresAt: string;
  candidateName: string;
}> {
  const requestKey = JSON.stringify([candidateId, requesterUserId, organizationId]);
  const existingInFlight = inFlightServerCvRequests.get(requestKey);
  if (existingInFlight) return existingInFlight;

  const task = (async () => {
    const precheck = await dbQuery<{
      id: string;
      has_cv: boolean;
      status: string;
      full_name: string | null;
      raw_token: string | null;
      expires_at: Date | null;
    }>(
      `SELECT
         c.id,
         c.has_cv,
         c.status::text AS status,
         p.full_name,
         req.raw_token,
         req.expires_at
       FROM public.candidates c
       LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
       LEFT JOIN LATERAL (
         SELECT raw_token, expires_at
         FROM public.candidate_cv_requests
         WHERE candidate_id = c.id AND requester_id = $2 AND organization_id IS NOT DISTINCT FROM $3
           AND uploaded_at IS NULL
           AND cancelled_at IS NULL
           AND expires_at > NOW()
           AND raw_token IS NOT NULL
         ORDER BY created_at DESC
         LIMIT 1
       ) req ON true
       WHERE c.id = $1 AND c.status <> 'DEACTIVATED'
       LIMIT 1`,
      [candidateId, requesterUserId, organizationId || null]
    );

    const row = precheck.rows[0];
    if (!row) {
      const err: any = new Error('Candidate not found');
      err.statusCode = 404;
      throw err;
    }
    if (row.has_cv) {
      const err: any = new Error('Candidate already has an active CV uploaded');
      err.statusCode = 400;
      throw err;
    }

    // Fast path: active token already exists & candidate status is already CV_REQUESTED
    if (row.raw_token && row.expires_at && row.status === 'CV_REQUESTED') {
      return {
        success: true,
        token: row.raw_token,
        uploadUrl: `/upload-cv/${row.raw_token}`,
        expiresAt: new Date(row.expires_at).toISOString(),
        candidateName: row.full_name || 'Candidate',
      };
    }

    return withTransaction(async (client) => {
      let token = row.raw_token;
      let expiresAtIso = row.expires_at ? new Date(row.expires_at).toISOString() : '';

      if (!token) {
        const orgId = await resolveOrganizationId(organizationId, client);
        const userId = await resolveUserId(requesterUserId, client);
        if (!userId) {
          throw new Error('No active requester user found to issue CV request link');
        }

        token = crypto.randomBytes(24).toString('hex');
        const tokenHash = sha256(token);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        expiresAtIso = expiresAt.toISOString();

        await client.query(
          `INSERT INTO public.candidate_cv_requests (
             id, candidate_id, requester_id, organization_id, token_hash, raw_token, status, expires_at, created_at
           ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, NOW())`,
          [crypto.randomUUID(), candidateId, userId, orgId, tokenHash, token, expiresAt]
        );
      }

      if (row.status !== 'CV_REQUESTED') {
        await client.query(
          `UPDATE public.candidates SET status = 'CV_REQUESTED', updated_at = NOW() WHERE id = $1`,
          [candidateId]
        );
        await client.query(
          `UPDATE public.candidate_search_documents SET status = 'CV_REQUESTED', updated_at = NOW() WHERE candidate_id = $1`,
          [candidateId]
        );
      }

      return {
        success: true,
        token,
        uploadUrl: `/upload-cv/${token}`,
        expiresAt: expiresAtIso,
        candidateName: row.full_name || 'Candidate',
      };
    }).then(async result => { await afterIngestionCommit(invalidateSearchCache); return result; });
  })().finally(() => {
    inFlightServerCvRequests.delete(requestKey);
  });

  inFlightServerCvRequests.set(requestKey, task);
  return task;
}

export async function getCvRequestByToken(token: string): Promise<{
  valid: boolean;
  expired?: boolean;
  alreadyUploaded?: boolean;
  candidateName?: string;
  candidateRole?: string;
  candidateCompany?: string;
  candidateCity?: string;
  candidateExperience?: number | null;
  candidateSkills?: string[];
  expiresAt?: string;
  message?: string;
}> {
  const tokenHash = sha256(token);
  const res = await dbQuery<{
    id: string;
    candidate_id: string;
    expires_at: Date;
    uploaded_at: Date | null;
    opened_at: Date | null;
    status: string;
    full_name: string | null;
    current_job_title: string | null;
    current_company: string | null;
    current_city: string | null;
    total_experience_months: number;
    primary_skills_summary: string[] | null;
  }>(
    `SELECT
       r.id, r.candidate_id, r.expires_at, r.uploaded_at, r.opened_at, r.status,
       p.full_name, c.current_job_title, c.current_company, c.current_city,
       c.total_experience_months, c.primary_skills_summary
     FROM public.candidate_cv_requests r
     JOIN public.candidates c ON c.id = r.candidate_id
     LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
     WHERE (r.token_hash = $1 OR r.raw_token = $2) AND r.cancelled_at IS NULL AND c.status <> 'DEACTIVATED'
     LIMIT 1`,
    [tokenHash, token]
  );

  const req = res.rows[0];
  if (!req) {
    return {
      valid: false,
      message: 'This CV upload link is invalid or does not exist.',
    };
  }

  if (req.uploaded_at || req.status === 'UPLOADED') {
    return {
      valid: false,
      alreadyUploaded: true,
      candidateName: req.full_name || 'Candidate',
      message: 'Your CV has already been uploaded via this link. Thank you!',
    };
  }

  if (new Date(req.expires_at).getTime() < Date.now()) {
    await dbQuery(
      `UPDATE public.candidate_cv_requests SET status = 'EXPIRED' WHERE id = $1`,
      [req.id]
    );
    return {
      valid: false,
      expired: true,
      candidateName: req.full_name || 'Candidate',
      message: 'This upload link has expired. Please request a fresh link from the recruiter.',
    };
  }

  await dbQuery(
    `UPDATE public.candidate_cv_requests
     SET opened_at = COALESCE(opened_at, NOW()),
         status = CASE WHEN status = 'PENDING' THEN 'OPENED' ELSE status END
     WHERE id = $1`,
    [req.id]
  );

  return {
    valid: true,
    candidateName: req.full_name || 'Candidate',
    candidateRole: req.current_job_title || undefined,
    candidateCompany: req.current_company || undefined,
    candidateCity: req.current_city || undefined,
    candidateExperience:
      req.total_experience_months > 0
        ? Math.round((req.total_experience_months / 12) * 10) / 10
        : null,
    candidateSkills: req.primary_skills_summary || [],
    expiresAt: new Date(req.expires_at).toISOString(),
  };
}

export async function saveRequestedCv(
  token: string,
  fileName: string,
  fileSize: number,
  enrichment?: EnrichedCandidateData,
  storageMeta?: {
    fileStoragePath?: string;
    storageKey?: string;
    mimeType?: string;
    processingStatus: 'completed' | 'needs_review';
    contentHash?: string;
    checksumSha256?: string;
    extractedText?: string | null;
  }
): Promise<{
  success: boolean;
  candidateName?: string;
  addedSkills?: string[];
  message: string;
}> {
  const tokenHash = sha256(token);

  return withTransaction(async (client) => {
    const reqRes = await client.query<{
      id: string;
      candidate_id: string;
      expires_at: Date;
      uploaded_at: Date | null;
      status: string;
      full_name: string | null;
      current_job_title: string | null;
      current_company: string | null;
      current_city: string | null;
      total_experience_months: number;
      primary_skills_summary: string[] | null;
    }>(
      `SELECT
         r.id, r.candidate_id, r.expires_at, r.uploaded_at, r.status,
         p.full_name, c.current_job_title, c.current_company, c.current_city,
         c.total_experience_months, c.primary_skills_summary
       FROM public.candidate_cv_requests r
       JOIN public.candidates c ON c.id = r.candidate_id
       LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
       WHERE (r.token_hash = $1 OR r.raw_token = $2) AND r.cancelled_at IS NULL AND c.status <> 'DEACTIVATED'
       LIMIT 1 FOR UPDATE OF r, c`,
      [tokenHash, token]
    );

    const req = reqRes.rows[0];
    if (!req) {
      return { success: false, message: 'Invalid upload token.' };
    }
    if (req.uploaded_at || req.status === 'UPLOADED') {
      return { success: false, message: 'CV has already been uploaded using this link.' };
    }
    if (new Date(req.expires_at).getTime() < Date.now()) {
      return { success: false, message: 'This upload link has expired.' };
    }

    const storageKey =
      storageMeta?.fileStoragePath ||
      storageMeta?.storageKey ||
      `cvs/${req.candidate_id}/${Date.now()}-${fileName}`;
    const mimeType =
      storageMeta?.mimeType ||
      (fileName.toLowerCase().endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf');
    const checksum =
      storageMeta?.contentHash ||
      storageMeta?.checksumSha256 ||
      sha256(storageKey);
    const extractedText =
      enrichment?.extractedText || storageMeta?.extractedText || null;

    await client.query(
      `UPDATE public.candidate_documents SET is_active = false, updated_at = NOW() WHERE candidate_id = $1 AND is_active = true`,
      [req.candidate_id]
    );

    const verRes = await client.query<{ next_ver: number }>(
      `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_ver FROM public.candidate_documents WHERE candidate_id = $1`,
      [req.candidate_id]
    );

    await client.query(
      `INSERT INTO public.candidate_documents (
         id, candidate_id, storage_key, file_name, mime_type, file_size_bytes,
         checksum_sha256, version_number, is_active, processing_status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9::"DocumentProcessingStatus", NOW(), NOW())`,
      [
        crypto.randomUUID(),
        req.candidate_id,
        storageKey.slice(0, 500),
        fileName.slice(0, 255),
        mimeType.slice(0, 100),
        Math.max(0, Math.round(fileSize || 0)),
        checksum.slice(0, 64),
        verRes.rows[0]?.next_ver ?? 1,
        mapFrontendDocStatusToDb(storageMeta?.processingStatus),
      ]
    );

    const nextCompany =
      enrichment?.currentCompany?.trim() ||
      enrichment?.current_company?.trim() ||
      req.current_company;
    const nextTitle =
      enrichment?.designation?.trim() ||
      enrichment?.current_job_title?.trim() ||
      req.current_job_title;
    const nextCity = enrichment?.city?.trim() || req.current_city;
    const expVal = enrichment?.experienceYears ?? enrichment?.experience_years;
    const nextExpMonths =
      expVal !== undefined
        ? Math.max(0, Math.round(expVal * 12))
        : req.total_experience_months;

    const existingLower = new Set(
      (req.primary_skills_summary || []).map((s) => s.toLowerCase())
    );
    const incomingSkills = (enrichment?.skills || [])
      .map((s) => s.trim())
      .filter(Boolean);
    const addedSkills = incomingSkills.filter(
      (s) => !existingLower.has(s.toLowerCase())
    );
    const nextSkills =
      incomingSkills.length > 0
        ? Array.from(new Set([...(req.primary_skills_summary || []), ...incomingSkills]))
        : req.primary_skills_summary || [];

    if (incomingSkills.length > 0) {
      await upsertSkillsAndRelations(client, req.candidate_id, nextSkills, 'CANDIDATE_SELF_UPLOAD');
    }
    if (enrichment?.phone) {
      await upsertPrimaryContact(client, req.candidate_id, 'PHONE_MOBILE', enrichment.phone);
    }
    await syncCandidateFingerprints(client, req.candidate_id, {
      phone: enrichment?.phone,
    });
    if (enrichment?.education && enrichment.education.length > 0) {
      await replaceEducationsAndExperiences(client, req.candidate_id, enrichment.education, undefined);
    }

    await client.query(
      `UPDATE public.candidates SET
         has_cv = true,
         status = 'AVAILABLE_WITH_CV',
         current_company = $2,
         current_job_title = $3,
         current_city = $4,
         total_experience_months = $5,
         primary_skills_summary = $6,
         updated_at = NOW()
       WHERE id = $1`,
      [req.candidate_id, nextCompany, nextTitle, nextCity, nextExpMonths, nextSkills]
    );

    await client.query(
      `UPDATE public.candidate_profiles SET
         notice_period = COALESCE($2, notice_period),
         current_salary = COALESCE($3, current_salary),
         summary = COALESCE($4, summary),
         raw_metadata = COALESCE(raw_metadata, '{}'::jsonb) || $5::jsonb,
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        req.candidate_id,
        enrichment?.notice_period || null,
        enrichment?.salary || null,
        enrichment?.summary || (extractedText ? extractedText.slice(0, 2000) : null),
        JSON.stringify({
          cv_status_label: 'AVAILABLE_WITH_CV',
          storage_provider: 'r2',
          processing_error_code: storageMeta?.processingStatus === 'needs_review' ? 'LOW_EXTRACTED_TEXT' : null,
          ...(extractedText ? { raw_text: extractedText } : {}),
        }),
      ]
    );

    await client.query(
      `UPDATE public.candidate_search_documents SET
         has_cv = true,
         status = 'AVAILABLE_WITH_CV',
         current_company = $2,
         current_job_title = $3,
         current_city = $4,
         total_experience_months = $5,
         canonical_skills = $6,
         summary_snippet = COALESCE($7, summary_snippet),
         cv_snippet = COALESCE($8, cv_snippet),
         updated_at = NOW()
       WHERE candidate_id = $1`,
      [
        req.candidate_id,
        nextCompany,
        nextTitle,
        nextCity,
        nextExpMonths,
        nextSkills.map((s) => s.toLowerCase()),
        enrichment?.summary ? enrichment.summary.slice(0, 500) : null,
        extractedText ? extractedText.slice(0, 12000) : null,
      ]
    );

    await client.query(
      `UPDATE public.candidate_cv_requests SET
         uploaded_at = NOW(), raw_token = NULL,
         status = 'UPLOADED'
       WHERE id = $1`,
      [req.id]
    );

    await client.query(
      'UPDATE public.candidate_cv_requests SET cancelled_at = NOW(), raw_token = NULL WHERE candidate_id = $1 AND id <> $2 AND uploaded_at IS NULL AND cancelled_at IS NULL',
      [req.candidate_id, req.id]
    );
    return {
      success: true,
      candidateName: req.full_name || 'Candidate',
      addedSkills,
      message: 'Your CV has been attached to your profile.',
    };
  }).then(async result => {
    if (result.success) await afterIngestionCommit(invalidateSearchCache);
    return result;
  });
}
