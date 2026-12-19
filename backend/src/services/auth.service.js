import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { sendMail } from '../utils/mailer.js';
import { AppError, transaction, logActivity } from '../utils/index.js';

// Dipakai saat email tidak ada, agar waktu respons login tetap mirip.
const dummyHash = bcrypt.hashSync('dummy-password', 12);

export async function createUser(db, { name, email, password, phone }, role, status, approverId = null) {
  const hash = await bcrypt.hash(password, 12);
  try {
    const [result] = await db.execute(
      `INSERT INTO users (name, email, password_hash, phone, role, status, approved_by, approved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, IF(? = 'ACTIVE', NOW(), NULL))`,
      [name, email, hash, phone ?? null, role, status, approverId, status],
    );
    return result.insertId;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new AppError(409, 'Email sudah terdaftar');
    throw err;
  }
}

export const register = (input, ip) =>
  transaction(async (db) => {
    const id = await createUser(db, input, 'PEMINJAM', 'PENDING');
    await db.execute(
      `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
       SELECT id, 'REGISTRATION', 'Pendaftaran baru', ?, 'user', ? FROM users
       WHERE role = 'ADMIN' AND status = 'ACTIVE'`,
      [`${input.name} menunggu persetujuan`, id],
    );
    await logActivity(db, id, 'REGISTER', id, ip);
    return { id, status: 'PENDING' };
  });

const recordLogin = (userId, email, success, meta = {}) =>
  pool.execute('INSERT INTO login_history (user_id, email, success, ip_address, user_agent) VALUES (?, ?, ?, ?, ?)', [
    userId, email, success, meta.ip ?? null, meta.ua ? meta.ua.slice(0, 255) : null,
  ]);

export async function verifyLogin({ email, password }, meta) {
  const [[user]] = await pool.execute(
    'SELECT id, name, email, role, status, password_hash FROM users WHERE email = ?',
    [email],
  );
  const match = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
  if (!user || !match) {
    await recordLogin(user?.id ?? null, email, false, meta);
    throw new AppError(401, 'Email atau password salah');
  }
  // Status hanya diberitahukan jika password benar.
  if (user.status !== 'ACTIVE') {
    await recordLogin(user.id, email, false, meta);
    throw new AppError(403, `Akun belum dapat login (status: ${user.status})`);
  }
  await recordLogin(user.id, email, true, meta);
  const { password_hash, ...safe } = user;
  return safe;
}

// ---------- Ganti password dan reset lewat OTP ----------
const digest = (value) => createHash('sha256').update(`${value}:${env.sessionSecret}`).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const invalid = () => new AppError(400, 'Kode tidak valid atau sudah kedaluwarsa');

// Hentikan sesi lain milik pengguna (sessionId = sesi yang dipertahankan).
export const endOtherSessions = (userId, sessionId = '') =>
  pool.execute("DELETE FROM sessions WHERE CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.userId')) AS UNSIGNED) = ? AND session_id <> ?", [userId, sessionId]);

export async function changePassword(userId, current, next, sessionId) {
  const [[user]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [userId]);
  if (!(await bcrypt.compare(current, user.password_hash))) throw new AppError(400, 'Password saat ini salah');
  if (current === next) throw new AppError(400, 'Password baru harus berbeda dari password lama');
  await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, 12), userId]);
  await endOtherSessions(userId, sessionId);
  await logActivity(pool, userId, 'CHANGE_PASSWORD', userId);
}

// Selalu berhasil dari sudut pandang pemanggil, agar email terdaftar tidak bisa ditebak.
export async function requestReset(email, ip) {
  const [[user]] = await pool.execute("SELECT id, email FROM users WHERE email = ? AND status = 'ACTIVE'", [email]);
  if (!user) return;
  const [[{ recent }]] = await pool.execute(
    'SELECT COUNT(*) AS recent FROM password_resets WHERE user_id = ? AND created_at > NOW() - INTERVAL 15 MINUTE',
    [user.id],
  );
  if (recent >= 3) return;
  const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await transaction(async (db) => {
    await db.execute('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
    await db.execute(
      'INSERT INTO password_resets (user_id, otp_hash, expires_at, ip_address) VALUES (?, ?, NOW() + INTERVAL 10 MINUTE, ?)',
      [user.id, digest(`otp:${user.id}:${otp}`), ip ?? null],
    );
  });
  await sendMail({
    to: user.email,
    subject: 'Kode reset password Smart Inventory',
    text: `Kode Anda: ${otp}\nBerlaku 10 menit. Abaikan pesan ini jika Anda tidak memintanya.`,
  });
}

export async function verifyOtp(email, otp) {
  const [[user]] = await pool.execute("SELECT id FROM users WHERE email = ? AND status = 'ACTIVE'", [email]);
  if (!user) throw invalid();
  // Percobaan salah dicatat di luar throw agar tidak ikut di-rollback.
  const token = await transaction(async (db) => {
    const [[row]] = await db.execute(
      `SELECT * FROM password_resets WHERE user_id = ? AND used_at IS NULL AND verified_at IS NULL AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [user.id],
    );
    if (!row) return null;
    if (!same(digest(`otp:${user.id}:${otp}`), row.otp_hash)) {
      await db.execute('UPDATE password_resets SET attempts = attempts + 1, used_at = IF(attempts >= 5, NOW(), NULL) WHERE id = ?', [row.id]);
      return null;
    }
    const value = randomBytes(32).toString('hex');
    await db.execute(
      'UPDATE password_resets SET token_hash = ?, verified_at = NOW(), expires_at = NOW() + INTERVAL 10 MINUTE WHERE id = ?',
      [digest(`token:${value}`), row.id],
    );
    return value;
  });
  if (!token) throw invalid();
  return { reset_token: token };
}

export async function resetPassword(email, resetToken, password) {
  const [[user]] = await pool.execute("SELECT id FROM users WHERE email = ? AND status = 'ACTIVE'", [email]);
  if (!user) throw invalid();
  await transaction(async (db) => {
    const [[row]] = await db.execute(
      `SELECT id FROM password_resets WHERE user_id = ? AND token_hash = ? AND verified_at IS NOT NULL
       AND used_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [user.id, digest(`token:${resetToken}`)],
    );
    if (!row) throw invalid();
    await db.execute('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [row.id]);
    await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(password, 12), user.id]);
    await logActivity(db, user.id, 'RESET_PASSWORD', user.id);
  });
  await endOtherSessions(user.id);
}
