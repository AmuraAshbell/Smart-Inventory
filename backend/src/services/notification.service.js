import { pool } from '../config/db.js';
import { AppError } from '../utils/index.js';

const fields = 'id, type, title, message, reference_type, reference_id, is_read, read_at, created_at';

export async function list(userId, { page, limit, is_read: isRead }) {
  const filter = isRead === undefined ? '' : 'AND is_read = ?';
  const params = isRead === undefined ? [userId] : [userId, isRead === 'true'];
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? ${filter}`,
    params,
  );
  const [[{ unread }]] = await pool.query(
    'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = FALSE',
    [userId],
  );
  const [items] = await pool.query(
    `SELECT ${fields} FROM notifications WHERE user_id = ? ${filter} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { items, page, limit, total, unread_count: unread };
}

export async function markRead(userId, id) {
  await pool.execute(
    'UPDATE notifications SET is_read = TRUE, read_at = COALESCE(read_at, NOW()) WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  const [[row]] = await pool.execute(`SELECT ${fields} FROM notifications WHERE id = ? AND user_id = ?`, [id, userId]);
  if (!row) throw new AppError(404, 'Notifikasi tidak ditemukan');
  return row;
}

export async function markAllRead(userId) {
  const [result] = await pool.execute(
    'UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE user_id = ? AND is_read = FALSE',
    [userId],
  );
  return { updated: result.affectedRows };
}
