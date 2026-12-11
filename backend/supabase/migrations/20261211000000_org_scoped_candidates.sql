-- Phase 5: Organization-scoped candidates (AUTHZ-4)
-- Adds uploaded_by and organization_id to candidates and candidate_documents.
-- Apply this migration BEFORE deploying the Phase 5 frontend code.
-- Existing rows get NULL for both columns (backward compatible — shared-pool access).

BEGIN;

-- 1. candidates: who uploaded, which org
ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS uploaded_by    UUID REFERENCES public.users(id)         ON DELETE SET NULL;

-- 2. candidate_documents: track who added each document version
ALTER TABLE public.candidate_documents
  ADD COLUMN IF NOT EXISTS uploaded_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- 3. Indexes for org-scoped queries
CREATE INDEX IF NOT EXISTS idx_candidates_organization_id
  ON public.candidates (organization_id)
  WHERE organization_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_candidates_uploaded_by
  ON public.candidates (uploaded_by)
  WHERE uploaded_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_candidate_documents_uploaded_by
  ON public.candidate_documents (uploaded_by)
  WHERE uploaded_by IS NOT NULL;

COMMIT;
