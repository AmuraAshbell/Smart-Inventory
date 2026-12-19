import { createHash } from 'node:crypto';
import { pool } from '../config/db.js';
import { AppError, transaction } from './index.js';

class Duplicate extends Error {}

// Kunci dan hasil disimpan dalam transaksi yang sama dengan perubahan stok.
// Jika transaksi gagal, kunci ikut batal sehingga request boleh diulang.
export async function idempotent(req, res, body, status, message, work) {
  const key = req.get('Idempotency-Key') ?? '';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) {
    throw new AppError(400, 'Header Idempotency-Key wajib (8-64 karakter)');
  }
  const scope = [req.user.id, req.route.path, key];
  const hash = createHash('sha256').update(JSON.stringify([req.params, body])).digest('hex');

  try {
    const data = await transaction(async (db) => {
      try {
        await db.execute(
          'INSERT INTO idempotency_keys (user_id, endpoint, idem_key, request_hash) VALUES (?, ?, ?, ?)',
          [...scope, hash],
        );
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') throw new Duplicate();
        throw err;
      }
      const result = await work(db);
      await db.execute(
        'UPDATE idempotency_keys SET response_status = ?, response_body = ? WHERE user_id = ? AND endpoint = ? AND idem_key = ?',
        [status, JSON.stringify(result), ...scope],
      );
      return result;
    });
    res.status(status).json({ success: true, message, data });
  } catch (err) {
    if (err.code === 'ER_LOCK_DEADLOCK') throw new AppError(409, 'Transaksi bentrok. Coba lagi.');
    if (!(err instanceof Duplicate)) throw err;
    const [[saved]] = await pool.execute(
      'SELECT request_hash, response_status, response_body FROM idempotency_keys WHERE user_id = ? AND endpoint = ? AND idem_key = ?',
      scope,
    );
    if (saved.request_hash !== hash) throw new AppError(409, 'Idempotency-Key sudah dipakai untuk data lain');
    res.status(saved.response_status).json({ success: true, message, data: saved.response_body });
  }
}
