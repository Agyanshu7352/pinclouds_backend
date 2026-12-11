const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function run() {
  const enums = ['NotificationPriority', 'EmailDeliveryStatus', 'OutboxStatus'];
  for (const e of enums) {
    const vals = await p.$queryRawUnsafe(`
      SELECT enumlabel FROM pg_enum JOIN pg_type ON pg_enum.enumtypid = pg_type.oid WHERE pg_type.typname = '${e}';
    `);
    console.log('ENUM:', e, vals);
  }
  await p.$disconnect();
}
run();
