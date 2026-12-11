const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function run() {
  const tables = ['notifications', 'notification_preferences', 'notification_emails', 'outbox_events'];
  for (const t of tables) {
    const indexes = await p.$queryRawUnsafe(`
      SELECT indexname, indexdef FROM pg_indexes WHERE tablename = '${t}';
    `);
    console.log('INDEXES FOR:', t, indexes);
  }
  await p.$disconnect();
}
run();
