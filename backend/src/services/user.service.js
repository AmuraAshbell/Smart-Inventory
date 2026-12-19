import { pool } from '../config/db.js';
import { AppError, transaction, logActivity } from '../utils/index.js';
import { createUser } from './auth.service.js';

export async function listUsers({ page, limit, role, status }) {
  const filters = Object.entries({ role, status }).filter(([, v]) => v);
  const where = filters.length ? `WHERE ${filters.map(([k]) => `${k} = ?`).join(' AND ')}` : '';
  const params = filters.map(([, v]) => v);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users ${where}`, params);
  const [items] = await pool.query(
    `SELECT id, name, email, phone, role, status, rejection_reason, created_at
     FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { items, page, limit, total };
}

export const createStaff = (input, actor, ip) =>
  transaction(async (db) => {
    const id = await createUser(db, input, input.role, 'ACTIVE', actor.id);
    await logActivity(db, actor.id, 'CREATE_STAFF', id, ip);
    return { id };
  });

async function lockUser(db, id) {
  const [[user]] = await db.execute('SELECT id, role, status FROM users WHERE id = ? FOR UPDATE', [id]);
  if (!user) throw new AppError(404, 'Pengguna tidak ditemukan');
  return user;
}

// reason = null berarti disetujui.
export const decideRegistration = (id, reason, actor, ip) =>
  transaction(async (db) => {
    const user = await lockUser(db, id);
    if (user.role !== 'PEMINJAM' || user.status !== 'PENDING') {
      throw new AppError(409, 'Pendaftaran sudah diproses');
    }
    const approved = reason === null;
    const status = approved ? 'ACTIVE' : 'REJECTED';
    await db.execute(
      'UPDATE users SET status = ?, approved_by = ?, approved_at = IF(?, NOW(), NULL), rejection_reason = ? WHERE id = ?',
      [status, approved ? actor.id : null, approved, reason, id],
    );
    await db.execute(
      `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
       VALUES (?, 'REGISTRATION', 'Status pendaftaran', ?, 'user', ?)`,
      [id, approved ? 'Akun disetujui' : `Akun ditolak: ${reason}`, id],
    );
    await logActivity(db, actor.id, approved ? 'APPROVE_USER' : 'REJECT_USER', id, ip);
    return { id, status };
  });

export const setStatus = (id, status, actor, ip) =>
  transaction(async (db) => {
    if (id === actor.id) throw new AppError(409, 'Tidak dapat mengubah status akun sendiri');
    const user = await lockUser(db, id);
    if (!['ACTIVE', 'INACTIVE'].includes(user.status)) {
      throw new AppError(409, 'Gunakan approve/reject untuk akun ini');
    }
    await db.execute('UPDATE users SET status = ? WHERE id = ?', [status, id]);
    await logActivity(db, actor.id, `SET_USER_${status}`, id, ip);
    return { id, status };
  });
