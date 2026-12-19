import bcrypt from 'bcrypt';
import { pool } from '../src/config/db.js';

const name = process.env.ADMIN_NAME?.trim();
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';

try {
  const [admins] = await pool.query("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1");
  if (admins.length) {
    console.log('Admin sudah ada. Tidak ada perubahan.');
  } else {
    const bytes = Buffer.byteLength(password);
    if (!name || !email?.includes('@') || bytes < 12 || bytes > 72) {
      throw new Error('Isi ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD (12-72 karakter).');
    }
    const hash = await bcrypt.hash(password, 12);
    await pool.execute(
      "INSERT INTO users (name, email, password_hash, role, status, approved_at) VALUES (?, ?, ?, 'ADMIN', 'ACTIVE', NOW())",
      [name, email, hash],
    );
    console.log(`Admin dibuat: ${email}`);
  }
} finally {
  await pool.end();
}
