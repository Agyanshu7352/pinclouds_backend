import { dbQuery } from './postgres';
import type { AdminCvRow } from '../types/cv';

const visible = "c.status NOT IN ('DEACTIVATED','MERGED')";
const statusSql = `CASE
  WHEN c.status = 'DUPLICATE_PENDING_REVIEW' THEN 'duplicate'
  WHEN c.status = 'PROCESSING_FAILED' OR doc.processing_status IN ('FAILED','REJECTED_MALICIOUS') THEN 'failed'
  WHEN doc.processing_status IN ('PENDING','PENDING_UPLOAD') THEN 'uploaded'
  WHEN doc.processing_status = 'QUEUED' THEN 'queued'
  WHEN doc.processing_status = 'NEEDS_HUMAN_REVIEW' THEN 'needs_review'
  WHEN doc.processing_status IN ('SCANNING_VIRUS','EXTRACTING_TEXT','PARSING_DATA','RESOLVING_CANDIDATE','PARSING')
    OR (doc.processing_status IS NULL AND c.status = 'CV_PROCESSING') THEN 'processing'
  ELSE 'completed' END`;

export async function adminCvCounts() {
  const { rows } = await dbQuery<{
    total: number; with_cv: number; without_cv: number;
    completed: number; queued: number; needs_review: number; failed: number;
  }>(`
    SELECT count(*)::int                                                          AS total,
      count(*) FILTER (WHERE has_cv)::int                                        AS with_cv,
      count(*) FILTER (WHERE NOT has_cv)::int                                    AS without_cv,
      count(*) FILTER (WHERE status = 'completed')::int                          AS completed,
      count(*) FILTER (WHERE status IN ('queued','processing'))::int              AS queued,
      count(*) FILTER (WHERE status = 'needs_review')::int                       AS needs_review,
      count(*) FILTER (WHERE status = 'failed')::int                             AS failed
    FROM (
      SELECT ${statusSql} AS status,
             (doc.candidate_id IS NOT NULL)                                       AS has_cv
      FROM public.candidates c
      LEFT JOIN (
        SELECT DISTINCT ON (candidate_id) candidate_id, processing_status::text AS processing_status
        FROM public.candidate_documents WHERE is_active
        ORDER BY candidate_id, version_number DESC, created_at DESC, id DESC
      ) doc ON doc.candidate_id = c.id
      WHERE ${visible}
    ) classified`);
  return rows[0];
}

export interface AdminCvFilters {
  query: string; status: string; city: string; designation: string; cvStatus: string;
  limit: number; cursorDate: string; cursorId: string;
}

export async function adminCvPage(filters: AdminCvFilters) {
  const values: unknown[] = [];
  const bind = (value: unknown) => { values.push(value); return '$' + values.length; };
  const where = [visible];
  if (filters.status) where.push(`(${statusSql}) = ${bind(filters.status)}`);
  if (filters.query) {
    const term = bind('%' + filters.query + '%');
    where.push(`(p.full_name ILIKE ${term} OR c.current_job_title ILIKE ${term} OR c.current_company ILIKE ${term}
      OR c.current_city ILIKE ${term} OR p.summary ILIKE ${term}
      OR EXISTS (SELECT 1 FROM public.candidate_search_documents s WHERE s.candidate_id = c.id AND s.cv_snippet ILIKE ${term})
      OR EXISTS (SELECT 1 FROM unnest(c.primary_skills_summary) skill WHERE skill ILIKE ${term}))`);
  }
  if (filters.city) where.push('c.current_city ILIKE ' + bind('%' + filters.city + '%'));
  if (filters.designation) where.push('c.current_job_title ILIKE ' + bind('%' + filters.designation + '%'));
  if (['WITH_CV','AVAILABLE_WITH_CV','AVAILABLE'].includes(filters.cvStatus)) where.push('c.has_cv');
  if (['WITHOUT_CV','NOT_AVAILABLE'].includes(filters.cvStatus)) where.push('NOT c.has_cv');
  if (filters.cvStatus === 'CV_REQUESTED') where.push("c.status = 'CV_REQUESTED'");
  if (filters.cursorDate) where.push(`(c.created_at, c.id) < (${bind(filters.cursorDate)}, ${bind(filters.cursorId)})`);

  const { rows } = await dbQuery<AdminCvRow & { cursor_date: string }>(`
    SELECT c.id, p.full_name, c.current_job_title AS designation_normalized,
      p.raw_metadata->>'designation_original' AS designation_original,
      COALESCE(doc.file_name, '') AS original_file_name, c.current_city AS city, c.current_country AS country,
      CASE WHEN c.total_experience_months > 0 THEN round(c.total_experience_months / 12.0, 1)::float8
        WHEN (p.raw_metadata->>'experience_years') ~ '^[0-9]{1,3}([.][0-9]{1,3})?$'
        THEN (p.raw_metadata->>'experience_years')::float8 ELSE 0 END AS experience_years,
      ARRAY(SELECT DISTINCT skill FROM (
        SELECT unnest(c.primary_skills_summary) AS skill
        UNION ALL SELECT s.name FROM public.candidate_skills cs JOIN public.skills s ON s.id = cs.skill_id
          WHERE cs.candidate_id = c.id
      ) skills ORDER BY skill) AS skills,
      ${statusSql} AS processing_status, c.created_at, c.created_at::text AS cursor_date
    FROM public.candidates c LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
    LEFT JOIN LATERAL (
      SELECT file_name, processing_status::text AS processing_status FROM public.candidate_documents
      WHERE candidate_id = c.id AND is_active ORDER BY version_number DESC, created_at DESC, id DESC LIMIT 1
    ) doc ON true
    WHERE ${where.join(' AND ')}
    ORDER BY c.created_at DESC, c.id DESC LIMIT ${bind(filters.limit + 1)}`, values);

  const has_more = rows.length > filters.limit;
  const page = rows.slice(0, filters.limit);
  const last = page.at(-1);
  return {
    cvs: page.map(({ cursor_date, ...cv }) => ({ ...cv, created_at: new Date(cv.created_at).toISOString() })),
    has_more,
    next_cursor: has_more && last ? { created_at: last.cursor_date, id: last.id } : null,
  };
}

