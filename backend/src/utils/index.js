import { pool } from '../config/db.js';

export class AppError extends Error {
  constructor(status, message, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export const ok = (res, data = {}, message = 'Berhasil', status = 200) =>
  res.status(status).json({ success: true, message, data });

export async function transaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export const logActivity = (db, userId, action, entityId, ip, entity = 'user') =>
  db.execute(
    "INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)",
    [userId, action, entity, entityId, ip ?? null],
  );
