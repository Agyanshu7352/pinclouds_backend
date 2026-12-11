import { prisma } from '../src/config/database';

async function main() {
  console.log('⚡ Setting up PostgreSQL Search Extensions and Indexes...');

  // 1. Extensions
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "pg_trgm";`);
  console.log('  ✅ pg_trgm extension verified');

  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "unaccent";`);
  console.log('  ✅ unaccent extension verified');

  // 2. GIN index on canonical_skills array
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_csd_canonical_skills 
    ON candidate_search_documents USING GIN(canonical_skills);
  `);
  console.log('  ✅ GIN index on canonical_skills verified');

  // 3. GiST trigram index on current_job_title and current_city
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_csd_job_title_trgm 
    ON candidate_search_documents USING GIST(current_job_title gist_trgm_ops);
  `);
  console.log('  ✅ GiST trigram index on current_job_title verified');

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_csd_city_trgm 
    ON candidate_search_documents USING GIST(current_city gist_trgm_ops);
  `);
  console.log('  ✅ GiST trigram index on current_city verified');

  console.log('🎉 PostgreSQL Search infrastructure is fully ready!');
}

main()
  .catch((e) => {
    console.error('Error setting up search indexes:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
