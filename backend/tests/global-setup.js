// Menyelaraskan database test dengan migrasi terbaru sebelum test berjalan.
export default async function setup() {
  process.env.VITEST = 'true';
  const { default: mysql } = await import('mysql2/promise');
  const { env } = await import('../src/config/env.js');
  const { migrate } = await import('../scripts/migrate-lib.js');
  const conn = await mysql.createConnection({ ...env.db, multipleStatements: true });
  try {
    await migrate(conn);
  } finally {
    await conn.end();
  }
}
