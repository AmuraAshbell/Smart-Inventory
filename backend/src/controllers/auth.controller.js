import { promisify } from 'node:util';
import { pool } from '../config/db.js';
import * as auth from '../services/auth.service.js';
import { generateToken } from '../middlewares/auth.js';
import { parse, schemas } from '../validators/index.js';
import { ok, logActivity } from '../utils/index.js';

export const csrf = (req, res) => ok(res, { csrfToken: generateToken(req) });

export async function register(req, res) {
  const data = await auth.register(parse(schemas.register, req.body), req.ip);
  ok(res, data, 'Pendaftaran diterima, menunggu persetujuan Admin', 201);
}

export async function login(req, res) {
  const input = parse(schemas.login, req.body);
  const user = await auth.verifyLogin(input, { ip: req.ip, ua: req.get('user-agent') });
  await promisify(req.session.regenerate.bind(req.session))(); // cegah session fixation
  req.session.userId = user.id;
  // "Ingat saya": sesi 30 hari. Tanpa itu tetap 8 jam.
  if (input.remember) req.session.cookie.maxAge = 30 * 24 * 60 * 60 * 1000;
  const csrfToken = generateToken(req, true);
  await logActivity(pool, user.id, 'LOGIN', user.id, req.ip);
  ok(res, { user, csrfToken }, 'Login berhasil');
}

export async function logout(req, res) {
  await logActivity(pool, req.user.id, 'LOGOUT', req.user.id, req.ip);
  await promisify(req.session.destroy.bind(req.session))();
  res.clearCookie('si.sid');
  ok(res, {}, 'Logout berhasil');
}

export const me = (req, res) => ok(res, { user: req.user });

export async function updateMe(req, res) {
  const { name, phone } = parse(schemas.profile, req.body);
  const newPhone = phone === undefined ? req.user.phone : phone;
  await pool.execute('UPDATE users SET name = ?, phone = ? WHERE id = ?', [name, newPhone, req.user.id]);
  ok(res, { user: { ...req.user, name, phone: newPhone } }, 'Profil diperbarui');
}
