// Query bersama. Nama tabel dan kolom hanya berasal dari kode dan skema validasi.
import { pool } from '../config/db.js';
import { AppError } from '../utils/index.js';

export async function list(table, { page, limit, q, ...filters }, searchColumns) {
  const where = [];
  const params = [];
  for (const [column, value] of Object.entries(filters)) {
    if (value === undefined) continue;
    where.push(`${column} = ?`);
    params.push(value);
  }
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    where.push(`(${searchColumns.map((c) => `${c} LIKE ?`).join(' OR ')})`);
    params.push(...searchColumns.map(() => like));
  }
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM ${table} ${sql}`, params);
  const [items] = await pool.query(
    `SELECT * FROM ${table} ${sql} ORDER BY name, id LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { items, page, limit, total };
}

export async function find(db, table, id, lock = false) {
  const [[row]] = await db.query(`SELECT * FROM ${table} WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!row) throw new AppError(404, 'Data tidak ditemukan');
  return row;
}

async function write(db, sql, params) {
  try {
    const [result] = await db.query(sql, params);
    return result;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new AppError(409, 'Nama atau kode sudah digunakan');
    throw err;
  }
}

export const insert = async (db, table, data) =>
  (await write(db, `INSERT INTO ${table} SET ?`, [data])).insertId;

export const update = (db, table, id, data) => write(db, `UPDATE ${table} SET ? WHERE id = ?`, [data, id]);
