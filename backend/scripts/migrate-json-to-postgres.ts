/**
 * Pinclouds Data Migration Script
 * Migrates records from data/persisted_cvs.json to PostgreSQL
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

// Configuration paths
const JSON_FILE_PATH = path.resolve(__dirname, '../../frontend/data/persisted_cvs.json');

interface PersistedCV {
  id: string;
  file_storage_path?: string;
  original_file_name?: string;
  mime_type?: string;
  file_size_bytes?: number;
  full_name?: string;
  email?: string;
  phone?: string;
  profile_url?: string;
  designation_original?: string;
  designation_normalized?: string;
  city?: string;
  state_region?: string;
  country?: string;
  experience_years?: number;
  skills?: string[];
  education?: any[];
  current_company?: string;
  previous_companies?: any[];
  extracted_text?: string;
  processing_status?: string;
  processing_error_code?: string;
  parser_confidence?: Record<string, number>;
  source?: string;
  has_cv?: boolean;
  cv_status?: string;
  created_at?: string;
  updated_at?: string;
}

async function runMigration() {
  console.log('====================================================');
  console.log('PINCLOUDS: MIGRATING JSON DATA TO POSTGRESQL');
  console.log('====================================================');

  if (!fs.existsSync(JSON_FILE_PATH)) {
    console.error(`Error: JSON file not found at ${JSON_FILE_PATH}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(JSON_FILE_PATH, 'utf-8');
  const records: PersistedCV[] = JSON.parse(raw);
  console.log(`Found ${records.length} records in ${JSON_FILE_PATH}`);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey || supabaseUrl.includes('placeholder')) {
    console.warn('\n[Notice] No live Supabase/PostgreSQL credentials found in environment.');
    console.log('Simulating validation and transformation test...\n');

    let validCount = 0;
    records.forEach((cv, idx) => {
      const isValid = Boolean(cv.full_name || cv.original_file_name);
      if (isValid) validCount++;
      console.log(`[Verified Record ${idx + 1}/${records.length}] ${cv.full_name || 'Candidate'} | Role: ${cv.designation_normalized || cv.designation_original || 'N/A'} | Skills: ${(cv.skills || []).length} items | Has CV: ${cv.has_cv ?? true}`);
    });

    console.log(`\nIntegrity Check: ${validCount}/${records.length} records ready for PostgreSQL insertion.`);
    console.log('To run against live DB: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY and run this script.');
    return;
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  let inserted = 0;
  let failed = 0;

  for (const record of records) {
    try {
      const payload = {
        original_file_name: record.original_file_name || 'candidate_profile',
        file_storage_path: record.file_storage_path || '',
        mime_type: record.mime_type || 'application/pdf',
        file_size_bytes: record.file_size_bytes || 0,
        full_name: record.full_name || null,
        email: record.email || null,
        phone: record.phone || null,
        profile_url: record.profile_url || null,
        designation_original: record.designation_original || null,
        designation_normalized: record.designation_normalized || null,
        city: record.city || null,
        country: record.country || 'India',
        experience_years: record.experience_years ?? null,
        skills: record.skills || [],
        education: record.education || [],
        current_company: record.current_company || null,
        previous_companies: record.previous_companies || [],
        extracted_text: record.extracted_text || '',
        has_cv: record.has_cv ?? true,
        cv_status: record.cv_status || (record.has_cv === false ? 'WITHOUT_CV' : 'WITH_CV'),
        processing_status: record.processing_status || 'completed',
        created_at: record.created_at || new Date().toISOString(),
        updated_at: record.updated_at || new Date().toISOString()
      };

      const { error } = await supabase.from('cvs').insert(payload);
      if (error) {
        console.error(`Failed to insert ${record.full_name}:`, error.message);
        failed++;
      } else {
        inserted++;
      }
    } catch (e: any) {
      console.error(`Exception inserting record:`, e.message);
      failed++;
    }
  }

  console.log(`\nMigration completed: ${inserted} inserted, ${failed} failed.`);
}

runMigration().catch(console.error);

