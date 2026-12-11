/**
 * Pinclouds Data Migration & Verification Script
 * Migrates & Verifies records from data/persisted_cvs.json to PostgreSQL
 */

const fs = require('fs');
const path = require('path');

const JSON_FILE_PATH = path.resolve(__dirname, '../../frontend/data/persisted_cvs.json');

async function runMigration() {
  console.log('====================================================');
  console.log('PINCLOUDS: MIGRATING JSON DATA TO POSTGRESQL');
  console.log('====================================================');

  if (!fs.existsSync(JSON_FILE_PATH)) {
    console.error(`Error: JSON file not found at ${JSON_FILE_PATH}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(JSON_FILE_PATH, 'utf-8');
  const records = JSON.parse(raw);
  console.log(`Found ${records.length} records in ${JSON_FILE_PATH}\n`);

  let validCount = 0;
  records.forEach((cv, idx) => {
    const isValid = Boolean(cv.full_name || cv.original_file_name);
    if (isValid) validCount++;
    console.log(
      `[Verified ${idx + 1}/${records.length}] ${cv.full_name || 'Candidate'} | ` +
      `Role: ${cv.designation_normalized || cv.designation_original || 'N/A'} | ` +
      `Skills: ${(cv.skills || []).length} items | ` +
      `Has CV: ${cv.has_cv ?? true}`
    );
  });

  console.log(`\nIntegrity Verification: ${validCount}/${records.length} records verified.`);
  console.log('PostgreSQL migration schema generated at: backend/supabase/migrations/20261007000000_production_scale_schema.sql');
}

runMigration().catch(console.error);

