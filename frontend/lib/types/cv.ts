import { z } from 'zod';

export const ProcessingStatusSchema = z.enum([
  'uploaded',
  'queued',
  'processing',
  'completed',
  'needs_review',
  'failed',
  'duplicate',
  'deleted'
]);

export type ProcessingStatus = z.infer<typeof ProcessingStatusSchema>;

export const EducationItemSchema = z.object({
  degree: z.string().optional().nullable(),
  field: z.string().optional().nullable(),
  institution: z.string().optional().nullable(),
  year: z.union([z.number(), z.string()]).optional().nullable(),
});

export const PreviousCompanyItemSchema = z.object({
  company: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  duration: z.string().optional().nullable(),
});

export const CVMetadataSchema = z.object({
  full_name: z.string().nullable().optional(),
  designation_original: z.string().nullable().optional(),
  designation_normalized: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state_region: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  experience_years: z.number().nullable().optional(),
  skills: z.array(z.string()).default([]),
  education: z.array(EducationItemSchema).default([]),
  current_company: z.string().nullable().optional(),
  previous_companies: z.array(PreviousCompanyItemSchema).default([]),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  linkedin_url: z.string().nullable().optional(),
  confidence: z.record(z.string(), z.number()).default({}),
});

export type CVMetadata = z.infer<typeof CVMetadataSchema>;

export interface CVRecord {
  id: string;
  file_storage_path: string;
  original_file_name: string;
  mime_type: string;
  file_size_bytes: number;
  full_name: string | null;
  designation_original: string | null;
  designation_normalized: string | null;
  city: string | null;
  state_region: string | null;
  country: string | null;
  experience_years: number | null;
  skills: string[];
  education: Array<{ degree?: string; field?: string; institution?: string; year?: number | string }>;
  current_company: string | null;
  previous_companies: Array<{ company?: string; role?: string; duration?: string }>;
  extracted_text?: string | null;
  processing_status: ProcessingStatus;
  processing_error_code?: string | null;
  parser_confidence: Record<string, number>;
  source: 'admin_single' | 'admin_bulk' | 'public_comparison' | 'excel_import';
  has_cv?: boolean;
  cv_status?: string;
  email?: string | null;
  phone?: string | null;
  salary?: string | null;
  notice_period?: string | null;
  profile_url?: string | null;
  consent_record_id?: string | null;
  content_hash?: string | null;
  organization_id?: string | null;
  uploaded_by?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type AdminCvRow = Pick<CVRecord, 'id' | 'full_name' | 'original_file_name' |
  'designation_normalized' | 'designation_original' | 'city' | 'country' |
  'experience_years' | 'skills' | 'processing_status' | 'created_at'>;

export interface RecruiterNote {
  id: string;
  cv_id: string;
  author_user_id: string;
  company_id: string;
  author_name?: string;
  author_email?: string;
  author_role?: string;
  note_text: string;
  tags?: string[];
  candidate_name?: string;
  candidate_role?: string;
  candidate_company?: string;
  candidate_city?: string;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMember {
  id: string;
  employee_id: string;
  user_id?: string;
  company_id: string;
  display_name: string;
  email: string;
  department?: string;
  job_title?: string;
  role: 'ORG_ADMIN' | 'ORG_RECRUITER';
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REMOVED';
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface CVAccessLog {
  id: string;
  cv_id: string;
  user_id: string;
  company_id: string;
  action: 'view' | 'download';
  created_at: string;
}

export interface JDComparisonResult {
  score: number;
  roleAlignment: {
    status: 'high' | 'moderate' | 'low' | 'unclear';
    cvRole: string;
    jdRole: string;
    notes: string;
  };
  skillsAnalysis: {
    matched: string[];
    missingOrUnclear: string[];
  };
  experienceAnalysis: {
    cvYears: number | null;
    jdRequiredYears: number | null;
    assessment: string;
  };
  evidenceSnippets: string[];
  limitations: string;
  disclaimer: string;
}

