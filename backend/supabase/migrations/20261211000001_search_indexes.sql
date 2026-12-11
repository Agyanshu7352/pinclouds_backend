-- Phase 6: Search performance indexes
-- Apply after migration 20261211000000_org_scoped_candidates.sql
-- Supabase/Postgres 14+ required for generated tsvector column.

BEGIN;

-- Trigram support (may already exist)
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ─── candidates ────────────────────────────────────────────────────────────

-- GIN trigram: ILIKE on city, job title, company name
CREATE INDEX IF NOT EXISTS idx_candidates_city_trgm
  ON public.candidates USING GIN (current_city gin_trgm_ops)
  WHERE current_city IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_candidates_jobtitle_trgm
  ON public.candidates USING GIN (current_job_title gin_trgm_ops)
  WHERE current_job_title IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_candidates_company_trgm
  ON public.candidates USING GIN (current_company gin_trgm_ops)
  WHERE current_company IS NOT NULL;

-- B-tree: keyset (cursor-based) pagination — most queries ORDER BY created_at DESC, id DESC
CREATE INDEX IF NOT EXISTS idx_candidates_keyset
  ON public.candidates (created_at DESC, id DESC)
  WHERE status NOT IN ('DEACTIVATED', 'MERGED');

-- B-tree: experience range filter
CREATE INDEX IF NOT EXISTS idx_candidates_exp_months
  ON public.candidates (total_experience_months)
  WHERE status NOT IN ('DEACTIVATED', 'MERGED');

-- B-tree: has_cv boolean filter (partial for the common has_cv = true case)
CREATE INDEX IF NOT EXISTS idx_candidates_has_cv_true
  ON public.candidates (created_at DESC)
  WHERE has_cv = true AND status NOT IN ('DEACTIVATED', 'MERGED');

-- ─── candidate_profiles ────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_candidate_profiles_fullname_trgm
  ON public.candidate_profiles USING GIN (full_name gin_trgm_ops)
  WHERE full_name IS NOT NULL;

-- ─── candidate_search_documents ────────────────────────────────────────────

-- GIN on canonical_skills array — enables fast && overlap operator
CREATE INDEX IF NOT EXISTS idx_csd_canonical_skills_gin
  ON public.candidate_search_documents USING GIN (canonical_skills);

-- Generated tsvector for full-text keyword search (Postgres 12+)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'candidate_search_documents'
      AND column_name  = 'search_vector'
  ) THEN
    ALTER TABLE public.candidate_search_documents
      ADD COLUMN search_vector tsvector
      GENERATED ALWAYS AS (
        to_tsvector('english',
          coalesce(full_name,         '') || ' ' ||
          coalesce(current_job_title, '') || ' ' ||
          coalesce(current_company,   '') || ' ' ||
          coalesce(summary_snippet,   '') || ' ' ||
          coalesce(cv_snippet,        '')
        )
      ) STORED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_csd_search_vector_gin
  ON public.candidate_search_documents USING GIN (search_vector);

COMMIT;
