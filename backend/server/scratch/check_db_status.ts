import { prisma } from '../src/config/database';

async function main() {
  const candidates = await prisma.candidate.count();
  const skills = await prisma.skill.count();
  const categories = await prisma.skillCategory.count();
  console.log({ candidates, skills, categories });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
