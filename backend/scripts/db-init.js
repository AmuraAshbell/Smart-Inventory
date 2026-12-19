import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';
import { migrate } from './migrate-lib.js';

const { database, ...server } = env.db;
const conn = await mysql.createConnection({ ...server, multipleStatements: true });
try {
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${database}\``);
  const [tables] = await conn.query('SHOW TABLES');
  if (tables.length) throw new Error(`Database ${database} tidak kosong. Dibatalkan.`);
  await conn.query(await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  await migrate(conn);
  console.log('Schema berhasil dibuat.');
} finally {
  await conn.end();
}
