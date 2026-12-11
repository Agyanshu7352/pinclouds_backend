-- Pinclouds CV Intelligence Platform
-- Migration: 20260920000000_init_schema.sql
-- Description: Core schema, tables, vector extensions, and RLS policies

-- 1. Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. Companies table
CREATE TABLE IF NOT EXISTS public.companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Users table (links to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
    role TEXT NOT NULL CHECK (role IN ('platform_admin', 'company_admin', 'recruiter')),
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Consent Records table
CREATE TABLE IF NOT EXISTS public.consent_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_id UUID, -- Optional at consent time, linked upon CV creation
    consent_type TEXT NOT NULL DEFAULT 'repository_inclusion',
    notice_version TEXT NOT NULL DEFAULT '1.0',
    granted BOOLEAN NOT NULL DEFAULT FALSE,
    source TEXT NOT NULL CHECK (source IN ('public_comparison', 'admin_upload', 'direct_application')),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    proof_metadata JSONB DEFAULT '{}'::JSONB
);

-- 5. CVs Repository table
CREATE TABLE IF NOT EXISTS public.cvs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_storage_path TEXT NOT NULL,
    original_file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    full_name TEXT,
    designation_original TEXT,
    designation_normalized TEXT,
    city TEXT,
    state_region TEXT,
    country TEXT,
    experience_years NUMERIC(4, 1),
    skills TEXT[] DEFAULT ARRAY[]::TEXT[],
    education JSONB DEFAULT '[]'::JSONB,
    current_company TEXT,
    previous_companies JSONB DEFAULT '[]'::JSONB,
    extracted_text TEXT,
    processing_status TEXT NOT NULL DEFAULT 'uploaded' CHECK (
        processing_status IN ('uploaded', 'queued', 'processing', 'completed', 'needs_review', 'failed', 'duplicate', 'deleted')
    ),
    processing_error_code TEXT,
    parser_confidence JSONB DEFAULT '{}'::JSONB,
    source TEXT NOT NULL DEFAULT 'admin_single' CHECK (
        source IN ('admin_single', 'admin_bulk', 'public_comparison')
    ),
    consent_record_id UUID REFERENCES public.consent_records(id) ON DELETE SET NULL,
    content_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

-- Add foreign key back to consent_records if needed
ALTER TABLE public.consent_records 
    ADD CONSTRAINT fk_consent_cv 
    FOREIGN KEY (cv_id) REFERENCES public.cvs(id) ON DELETE SET NULL;

-- 6. CV Embeddings table (pgvector)
CREATE TABLE IF NOT EXISTS public.cv_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_id UUID NOT NULL REFERENCES public.cvs(id) ON DELETE CASCADE,
    model_name TEXT NOT NULL DEFAULT 'text-embedding-3-small',
    model_version TEXT NOT NULL DEFAULT '1.0',
    embedding vector(1536),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Processing Jobs table
CREATE TABLE IF NOT EXISTS public.processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_id UUID NOT NULL REFERENCES public.cvs(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (
        status IN ('queued', 'processing', 'completed', 'failed', 'retry')
    ),
    attempt_count INT NOT NULL DEFAULT 0,
    last_error_code TEXT,
    last_error_message TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Recruiter Notes table
CREATE TABLE IF NOT EXISTS public.recruiter_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_id UUID NOT NULL REFERENCES public.cvs(id) ON DELETE CASCADE,
    author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    note_text TEXT NOT NULL,
    tags TEXT[] DEFAULT ARRAY[]::TEXT[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Saved Searches table
CREATE TABLE IF NOT EXISTS public.saved_searches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    filters JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. CV Access / Audit Logs
CREATE TABLE IF NOT EXISTS public.cv_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_id UUID NOT NULL REFERENCES public.cvs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('view', 'download')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. JD Comparisons (Temporary / Privacy Conscious)
CREATE TABLE IF NOT EXISTS public.jd_comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    cv_id UUID REFERENCES public.cvs(id) ON DELETE SET NULL,
    score NUMERIC(5, 2) NOT NULL,
    result_summary JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

-- ==============================================================================
-- INDEXES FOR FAST QUERYING & SEARCH
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_cvs_processing_status ON public.cvs(processing_status);
CREATE INDEX IF NOT EXISTS idx_cvs_designation_normalized ON public.cvs(designation_normalized);
CREATE INDEX IF NOT EXISTS idx_cvs_city ON public.cvs(city);
CREATE INDEX IF NOT EXISTS idx_cvs_country ON public.cvs(country);
CREATE INDEX IF NOT EXISTS idx_cvs_experience_years ON public.cvs(experience_years);
CREATE INDEX IF NOT EXISTS idx_cvs_skills ON public.cvs USING GIN(skills);
CREATE INDEX IF NOT EXISTS idx_cvs_deleted_at ON public.cvs(deleted_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cvs_content_hash ON public.cvs(content_hash);
CREATE INDEX IF NOT EXISTS idx_recruiter_notes_cv ON public.recruiter_notes(cv_id);
CREATE INDEX IF NOT EXISTS idx_recruiter_notes_company ON public.recruiter_notes(company_id);
CREATE INDEX IF NOT EXISTS idx_processing_jobs_status ON public.processing_jobs(status);
CREATE INDEX IF NOT EXISTS idx_cv_embeddings_cv ON public.cv_embeddings(cv_id);

-- Vector similarity index (HNSW for pgvector)
CREATE INDEX IF NOT EXISTS idx_cv_embeddings_vector 
    ON public.cv_embeddings 
    USING hnsw (embedding vector_cosine_ops);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cvs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cv_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruiter_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cv_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jd_comparisons ENABLE ROW LEVEL SECURITY;

-- Helper function to get current user's role
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT LANGUAGE SQL STABLE SECURITY DEFINER AS $$
    SELECT role FROM public.users WHERE id = auth.uid();
$$;

-- Helper function to get current user's company_id
CREATE OR REPLACE FUNCTION public.current_user_company_id()
RETURNS UUID LANGUAGE SQL STABLE SECURITY DEFINER AS $$
    SELECT company_id FROM public.users WHERE id = auth.uid();
$$;

-- Users policies
CREATE POLICY "Users can view self profile" ON public.users
    FOR SELECT USING (auth.uid() = id OR public.current_user_role() = 'platform_admin');

-- CVs policies
-- Admins can view, insert, update, delete any CV
CREATE POLICY "Platform admins full access to CVs" ON public.cvs
    FOR ALL USING (public.current_user_role() = 'platform_admin');

-- Recruiters can view only completed non-deleted CVs
CREATE POLICY "Recruiters can view active CVs" ON public.cvs
    FOR SELECT USING (
        public.current_user_role() IN ('recruiter', 'company_admin') 
        AND processing_status = 'completed' 
        AND deleted_at IS NULL
    );

-- Recruiter Notes policies (strict tenant isolation by company_id)
CREATE POLICY "Platform admins can view notes if permitted" ON public.recruiter_notes
    FOR SELECT USING (public.current_user_role() = 'platform_admin');

CREATE POLICY "Recruiters view own company notes" ON public.recruiter_notes
    FOR SELECT USING (company_id = public.current_user_company_id());

CREATE POLICY "Recruiters insert own company notes" ON public.recruiter_notes
    FOR INSERT WITH CHECK (
        company_id = public.current_user_company_id() 
        AND author_user_id = auth.uid()
    );

CREATE POLICY "Recruiters update own company notes" ON public.recruiter_notes
    FOR UPDATE USING (
        company_id = public.current_user_company_id() 
        AND author_user_id = auth.uid()
    );

CREATE POLICY "Recruiters delete own company notes" ON public.recruiter_notes
    FOR DELETE USING (
        company_id = public.current_user_company_id() 
        AND author_user_id = auth.uid()
    );

-- CV Access Logs policies
CREATE POLICY "Platform admin view all access logs" ON public.cv_access_logs
    FOR SELECT USING (public.current_user_role() = 'platform_admin');

CREATE POLICY "Recruiters view own company access logs" ON public.cv_access_logs
    FOR SELECT USING (company_id = public.current_user_company_id());

CREATE POLICY "Recruiters insert access logs" ON public.cv_access_logs
    FOR INSERT WITH CHECK (
        company_id = public.current_user_company_id() 
        AND user_id = auth.uid()
    );

