import { promisify } from 'node:util';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import * as auth from '../services/auth.service.js';
import * as loss from '../services/loss.service.js';
import { getSettings, updateSettings } from '../services/settings.service.js';
import { parse, schemas } from '../validators/index.js';
import { extra } from '../validators/extra.js';
import { AppError, ok, logActivity } from '../utils/index.js';
import { limiter } from '../utils/limit.js';
import { imageUpload, saveImage, removeImage, sendImage } from '../utils/upload.js';

const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];
const admin = [requireAuth, requireRole('ADMIN')];
const hour = 60 * 60 * 1000;
const escapeLike = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const reasonBody = z.strictObject({ reason: z.string().trim().min(3).max(255) });

async function paged(sql, countSql, params, { page, limit }) {
  const [[{ total }]] = await pool.query(countSql, params);
  const [items] = await pool.query(`${sql} LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  return { items, page, limit, total };
}

export function extraRoutes(router) {
  // ----- Password -----
  router.patch('/auth/password', requireAuth, async (req, res) => {
    const body = parse(extra.changePassword, req.body);
    await auth.changePassword(req.user.id, body.current_password, body.new_password, req.sessionID);
    ok(res, {}, 'Password diperbarui. Sesi di perangkat lain dihentikan.');
  });
  router.post('/auth/forgot-password', limiter(hour, 5), async (req, res) => {
    const { email } = parse(extra.forgot, req.body);
    await auth.requestReset(email, req.ip).catch((err) => console.error('Reset password gagal:', err.message));
    ok(res, {}, 'Jika email terdaftar, kode verifikasi telah dikirim.');
  });
  router.post('/auth/verify-otp', limiter(15 * 60 * 1000, 10), async (req, res) => {
    const { email, otp } = parse(extra.verifyOtp, req.body);
    ok(res, await auth.verifyOtp(email, otp), 'Kode valid');
  });
  router.post('/auth/reset-password', limiter(hour, 10), async (req, res) => {
    const body = parse(extra.resetPassword, req.body);
    await auth.resetPassword(body.email, body.reset_token, body.password);
    ok(res, {}, 'Password berhasil diubah. Silakan masuk.');
  });

  // ----- Foto profil -----
  router.post('/auth/me/avatar', requireAuth, imageUpload(), async (req, res) => {
    const filename = await saveImage(req.file);
    await pool.execute('UPDATE users SET avatar_path = ? WHERE id = ?', [filename, req.user.id]);
    await removeImage(req.user.avatar_path);
    ok(res, { avatar_path: filename }, 'Foto profil disimpan');
  });
  router.get('/auth/me/avatar', requireAuth, (req, res, next) => sendImage(res, next, req.user.avatar_path));
  router.delete('/auth/me/avatar', requireAuth, async (req, res) => {
    await pool.execute('UPDATE users SET avatar_path = NULL WHERE id = ?', [req.user.id]);
    await removeImage(req.user.avatar_path);
    ok(res, {}, 'Foto profil dihapus');
  });

  // ----- Riwayat login dan data peminjam -----
  router.get('/login-history', admin, async (req, res) => {
    const query = parse(extra.page, req.query);
    const where = [];
    const params = [];
    if (query.q) { where.push('h.email LIKE ?'); params.push(escapeLike(query.q)); }
    if (query.success) { where.push('h.success = ?'); params.push(query.success === 'true'); }
    if (query.from) { where.push('DATE(h.created_at) >= ?'); params.push(query.from); }
    if (query.to) { where.push('DATE(h.created_at) <= ?'); params.push(query.to); }
    const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    ok(res, await paged(
      `SELECT h.*, u.name, u.role FROM login_history h LEFT JOIN users u ON u.id = h.user_id ${sql} ORDER BY h.id DESC`,
      `SELECT COUNT(*) AS total FROM login_history h ${sql}`, params, query));
  });
  router.get('/borrowers', staff, async (req, res) => {
    const query = parse(extra.page, req.query);
    const where = ["role = 'PEMINJAM'", "status IN ('ACTIVE', 'INACTIVE')"];
    const params = [];
    if (query.q) { where.push('(name LIKE ? OR email LIKE ?)'); params.push(escapeLike(query.q), escapeLike(query.q)); }
    const sql = `WHERE ${where.join(' AND ')}`;
    ok(res, await paged(
      `SELECT id, name, email, phone, status, created_at,
         (SELECT COUNT(*) FROM borrowings b WHERE b.user_id = users.id AND b.status IN ('APPROVED', 'PARTIALLY_RETURNED')) AS active_borrowings
       FROM users ${sql} ORDER BY name, id`,
      `SELECT COUNT(*) AS total FROM users ${sql}`, params, query));
  });

  // ----- Pengaturan sistem -----
  router.get('/settings', requireAuth, async (req, res) => ok(res, await getSettings()));
  router.patch('/settings', admin, async (req, res) =>
    ok(res, await updateSettings(parse(extra.settings, req.body), req.user, req.ip), 'Pengaturan disimpan'));

  // ----- Laporan kehilangan -----
  router.get('/loss-reports', staff, async (req, res) => {
    const query = parse(extra.page, req.query);
    if (query.status) parse(z.enum(['PENDING_APPROVAL', 'APPROVED', 'REJECTED']), query.status);
    ok(res, await loss.list(query));
  });
  router.patch('/loss-reports/:id/approve', admin, async (req, res) =>
    ok(res, await loss.approve(parse(schemas.id, req.params.id), req.user, req.ip), 'Laporan disetujui'));
  router.patch('/loss-reports/:id/reject', admin, async (req, res) => {
    const { reason } = parse(reasonBody, req.body);
    ok(res, await loss.reject(parse(schemas.id, req.params.id), reason, req.user, req.ip), 'Laporan ditolak');
  });

  // ----- Foto bukti pengembalian (opsional) -----
  const findDetail = async (req) => {
    const [[row]] = await pool.execute(
      `SELECT x.id, x.evidence_path, b.user_id FROM return_details x JOIN returns r ON r.id = x.return_id
       JOIN borrowings b ON b.id = r.borrowing_id WHERE x.id = ?`,
      [parse(schemas.id, req.params.id)],
    );
    if (!row || (req.user.role === 'PEMINJAM' && row.user_id !== req.user.id)) throw new AppError(404, 'Data tidak ditemukan');
    return row;
  };
  router.post('/return-details/:id/evidence', staff, imageUpload(), async (req, res) => {
    const row = await findDetail(req);
    const filename = await saveImage(req.file);
    await pool.execute('UPDATE return_details SET evidence_path = ? WHERE id = ?', [filename, row.id]);
    await removeImage(row.evidence_path);
    await logActivity(pool, req.user.id, 'UPLOAD_EVIDENCE', row.id, req.ip, 'return_detail');
    ok(res, { evidence_path: filename }, 'Bukti disimpan');
  });
  router.get('/return-details/:id/evidence', requireAuth, async (req, res, next) =>
    sendImage(res, next, (await findDetail(req)).evidence_path));
}
