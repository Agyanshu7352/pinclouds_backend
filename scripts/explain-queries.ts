/**
 * EXPLAIN ANALYZE baseline for PinClouds search queries.
 *
 * Usage (from repo root, after npm install):
 *   cd frontend && npx ts-node --project tsconfig.json ../scripts/explain-queries.ts
 *
 * Requires DATABASE_URL in frontend/.env (or environment).
 * Runs EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) on each key query pattern and
 * prints the plan + timing so you can verify indexes are being used.
 *
 * Run after applying migrations 20261211000001_search_indexes.sql to confirm
 * the new indexes appear in the plans (look for "Index Scan" or "Bitmap Index Scan").
 */

import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .env from frontend/
try {
  const env = readFileSync(resolve(__dirname, '../frontend/.env'), 'utf-8');
  for (const line of env.split('\n')) {
    const [k, ...v] = line.split('=');
    if (k?.trim() && !k.startsWith('#') && !process.env[k.trim()]) {
      process.env[k.trim()] = v.join('=').trim().replace(/^["']|["']$/g, '');
    }
  }
} catch { /* env file optional */ }

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_CA_PEM
    ? { ca: process.env.DATABASE_CA_PEM.replace(/\\n/g, '\n') }
    : { rejectUnauthorized: false },
  max: 2,
  connectionTimeoutMillis: 10_000,
});

async function explain(label: string, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  try {
    const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${sql}`;
    const { rows } = await client.query<{ 'QUERY PLAN': string }>(explainSql, params);
    console.log(`\n${'─'.repeat(70)}`);
    console.log(`▶  ${label}`);
    console.log('─'.repeat(70));
    for (const row of rows) console.log(row['QUERY PLAN']);
  } catch (err: any) {
    console.error(`✗  ${label}: ${err.message}`);
  } finally {
    client.release();
  }
}

async function main() {
  console.log('PinClouds — EXPLAIN ANALYZE baseline');
  console.log('Apply migration 20261211000001_search_indexes.sql first.\n');

  // 1. Keyword search — should use GIN trigram on full_name + tsvector on cv_snippet
  await explain(
    'Keyword search: "React developer"',
    `SELECT c.id FROM public.candidates c
     LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
     LEFT JOIN public.candidate_search_documents s ON s.candidate_id = c.id
     WHERE c.status NOT IN ('DEACTIVATED','MERGED')
       AND (
         COALESCE(p.full_name,'') ILIKE $1
         OR COALESCE(c.current_job_title,'') ILIKE $1
         OR (s.search_vector IS NOT NULL AND s.search_vector @@ websearch_to_tsquery('english', $2))
       )
     ORDER BY c.created_at DESC, c.id DESC LIMIT 21`,
    ['%React developer%', 'React developer']
  );

  // 2. Skills filter — should use GIN && on canonical_skills
  await explain(
    'Skills filter: ["react","typescript","node.js"]',
    `SELECT c.id FROM public.candidates c
     LEFT JOIN public.candidate_search_documents s ON s.candidate_id = c.id
     WHERE c.status NOT IN ('DEACTIVATED','MERGED')
       AND (
         s.canonical_skills && $1::text[]
         OR EXISTS (SELECT 1 FROM unnest(c.primary_skills_summary) sk WHERE LOWER(sk) = ANY($1::text[]))
       )
     ORDER BY c.created_at DESC, c.id DESC LIMIT 21`,
    [['react', 'typescript', 'node.js']]
  );

  // 3. Experience range — should use idx_candidates_exp_months
  await explain(
    'Experience range: 3–7 years',
    `SELECT c.id FROM public.candidates c
     WHERE c.status NOT IN ('DEACTIVATED','MERGED')
       AND c.total_experience_months >= $1
       AND c.total_experience_months <= $2
     ORDER BY c.created_at DESC, c.id DESC LIMIT 21`,
    [36, 84]
  );

  // 4. City filter — should use idx_candidates_city_trgm
  await explain(
    'City filter ILIKE: "Bangalore"',
    `SELECT c.id FROM public.candidates c
     WHERE c.status NOT IN ('DEACTIVATED','MERGED')
       AND COALESCE(c.current_city,'') ILIKE $1
     ORDER BY c.created_at DESC, c.id DESC LIMIT 21`,
    ['%Bangalore%']
  );

  // 5. Keyset pagination — should use idx_candidates_keyset
  await explain(
    'Keyset pagination (second page)',
    `SELECT c.id FROM public.candidates c
     WHERE c.status NOT IN ('DEACTIVATED','MERGED')
       AND (c.created_at < $1::timestamptz OR (c.created_at = $1::timestamptz AND c.id < $2))
     ORDER BY c.created_at DESC, c.id DESC LIMIT 21`,
    [new Date().toISOString(), '00000000-0000-0000-0000-000000000000']
  );

  // 6. getCVById — should be a simple index scan on candidates.id (PK)
  await explain(
    'getCVById (PK lookup)',
    `SELECT c.id FROM public.candidates c
     LEFT JOIN public.candidate_profiles p ON p.candidate_id = c.id
     LEFT JOIN public.candidate_search_documents s ON s.candidate_id = c.id
     WHERE c.id = $1 LIMIT 1`,
    ['00000000-0000-0000-0000-000000000000']
  );

  // 7. Org-scoped getCVByIdForOrg — should use PK + idx_candidates_organization_id
  await explain(
    'getCVByIdForOrg (org filter)',
    `SELECT c.id FROM public.candidates c
     WHERE c.id = $1 AND (c.organization_id = $2 OR c.organization_id IS NULL) LIMIT 1`,
    ['00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001']
  );

  await pool.end();
  console.log('\n✓  Done. Look for "Index Scan" or "Bitmap Index Scan" in each plan.');
  console.log('   Sequential scans on large tables indicate a missing or unused index.');
}

main().catch(err => { console.error(err); pool.end(); process.exit(1); });
