import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';
import { migrate } from './migrate-lib.js';

const conn = await mysql.createConnection({ ...env.db, multipleStatements: true });
try {
  const ran = await migrate(conn);
  console.log(ran.length ? `Migrasi dijalankan: ${ran.join(', ')}` : 'Database sudah terbaru.');
} finally {
  await conn.end();
}
