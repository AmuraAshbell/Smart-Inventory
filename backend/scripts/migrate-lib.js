import { readdir, readFile } from 'node:fs/promises';

const dir = new URL('../../database/migrations/', import.meta.url);

// Jalankan migrasi yang belum tercatat, berurutan. conn harus multipleStatements dan sudah USE database.
export async function migrate(conn) {
  await conn.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(100) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const [done] = await conn.query('SELECT name FROM schema_migrations');
  const applied = new Set(done.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const ran = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    await conn.query(await readFile(new URL(file, dir), 'utf8'));
    await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
    ran.push(file);
  }
  return ran;
}
