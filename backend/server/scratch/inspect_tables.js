const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function run() {
  const tables = ['notifications', 'notification_preferences', 'notification_emails', 'outbox_events'];
  for (const t of tables) {
    const cols = await p.$queryRawUnsafe(`
      SELECT column_name, data_type, is_nullable, column_default 
      FROM information_schema.columns 
      WHERE table_name = '${t}'
      ORDER BY ordinal_position;
    `);
    console.log('TABLE:', t);
    console.log(cols);
  }
  await p.$disconnect();
}
run();
