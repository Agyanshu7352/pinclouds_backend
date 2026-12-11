import { prisma } from '../src/config/database';

async function main() {
  const result = await prisma.$queryRaw`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'candidate_search_documents';
  `;
  console.log('Search documents table exists:', result);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
