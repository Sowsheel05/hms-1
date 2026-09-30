const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function main() {
  const rows = await p.$queryRawUnsafe("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
  console.log('Tables:', rows.map(r => r.table_name).sort());
  await p.$disconnect();
}
main().catch(console.error);
