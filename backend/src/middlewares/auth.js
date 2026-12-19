import { csrfSync } from 'csrf-sync';
import { pool } from '../config/db.js';
import { AppError } from '../utils/index.js';

export const { csrfSynchronisedProtection: csrfProtection, generateToken } = csrfSync({
  getTokenFromRequest: (req) => req.headers['x-csrf-token'],
});

// Role dan status selalu dibaca ulang dari database, bukan dari client.
export async function requireAuth(req, res, next) {
  if (!req.session.userId) throw new AppError(401, 'Silakan login');
  const [[user]] = await pool.execute(
    'SELECT id, name, email, phone, avatar_path, role, status FROM users WHERE id = ?',
    [req.session.userId],
  );
  if (!user || user.status !== 'ACTIVE') throw new AppError(401, 'Silakan login');
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new AppError(403, 'Akses ditolak');
  next();
};
