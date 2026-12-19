// Fitur lanjutan: pengaturan, tanggal final, laporan kehilangan, password, OTP, riwayat login, foto, bukti.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { app } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { outbox } from '../../src/utils/mailer.js';
import { loginAs, setSetting } from '../helpers.js';

const run = Date.now();
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const day = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
let admin, staff, borrower, other, categoryId, seq = 0;
const files = [];

const makeItem = async (stock = 5) => {
  const [r] = await pool.query('INSERT INTO items (item_code, name, category_id, total_stock, available_stock) VALUES (?, ?, ?, ?, ?)', [`F${seq++}-${run}`, 'Barang', categoryId, stock, stock]);
  return r.insertId;
};
const loanBody = (item, extra = {}) => ({ borrow_date: day(0), due_date: day(3), purpose: 'Praktikum', items: [{ item_id: item, quantity: 1 }], ...extra });
const withKey = (req) => req.set('Idempotency-Key', randomUUID());
const stock = async (id) => (await pool.query('SELECT total_stock t, available_stock a, damaged_stock d, lost_stock l FROM items WHERE id = ?', [id]))[0][0];
const csrfAgent = async () => {
  const agent = request.agent(app);
  const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
  return { agent, post: (url, body) => agent.post(url).set('X-CSRF-Token', token).send(body) };
};

beforeAll(async () => {
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
  other = await loginAs('PEMINJAM', run + 1);
  categoryId = (await pool.query('INSERT INTO categories (name) VALUES (?)', [`Fitur ${run}`]))[0].insertId;
});
afterAll(async () => {
  await pool.query("UPDATE settings SET setting_value = CASE setting_key WHEN 'min_advance_days' THEN 0 WHEN 'max_borrow_days' THEN 30 ELSE 5 END");
  for (const f of files) await unlink(new URL(`../../uploads/${f}`, import.meta.url)).catch(() => {});
  await sessionStore.close();
  await pool.end();
});

describe('pengaturan dan aturan peminjaman', () => {
  it('hanya Admin yang mengubah; nilai divalidasi', async () => {
    expect((await staff.send('patch', '/api/settings', { max_borrow_days: 10 })).status).toBe(403);
    expect((await admin.send('patch', '/api/settings', { max_borrow_days: 0 })).status).toBe(400);
    expect((await admin.send('patch', '/api/settings', {})).status).toBe(400);
    expect((await borrower.get('/api/settings')).body.data).toHaveProperty('max_borrow_days');
  });

  it('durasi, jeda minimal, dan batas aktif ditegakkan', async () => {
    const item = await makeItem();
    await admin.send('patch', '/api/settings', { min_advance_days: 2, max_borrow_days: 5, max_active_borrowings: 2 });
    expect((await borrower.send('post', '/api/borrowings', loanBody(item))).status).toBe(400); // mulai hari ini < jeda 2 hari
    expect((await borrower.send('post', '/api/borrowings', loanBody(item, { borrow_date: day(2), due_date: day(9) }))).status).toBe(400); // 7 hari > 5
    const ok1 = await borrower.send('post', '/api/borrowings', loanBody(item, { borrow_date: day(2), due_date: day(4) }));
    const ok2 = await borrower.send('post', '/api/borrowings', loanBody(item, { borrow_date: day(2), due_date: day(4) }));
    const third = await borrower.send('post', '/api/borrowings', loanBody(item, { borrow_date: day(2), due_date: day(4) }));
    expect([ok1.status, ok2.status, third.status]).toEqual([201, 201, 409]);
    await admin.send('patch', '/api/settings', { min_advance_days: 0, max_borrow_days: 30, max_active_borrowings: 50 });
  });

  it('pengajuan bersamaan tidak melewati batas', async () => {
    const item = await makeItem();
    await admin.send('patch', '/api/settings', { max_active_borrowings: 1 });
    const res = await Promise.all([1, 2, 3].map(() => other.send('post', '/api/borrowings', loanBody(item))));
    expect(res.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    await admin.send('patch', '/api/settings', { max_active_borrowings: 50 });
  });

  it('catatan tersimpan; Petugas mengubah tanggal saat approval dan peminjam diberi tahu', async () => {
    const item = await makeItem();
    const created = (await borrower.send('post', '/api/borrowings', loanBody(item, { notes: 'Ambil sore' }))).body.data;
    expect(created.notes).toBe('Ambil sore');
    expect((await staff.send('patch', `/api/borrowings/${created.id}/approve`, { due_date: day(60) })).status).toBe(400); // melebihi batas durasi
    expect((await staff.send('patch', `/api/borrowings/${created.id}/approve`, { borrow_date: day(-1) })).status).toBe(400);
    const res = await staff.send('patch', `/api/borrowings/${created.id}/approve`, { borrow_date: day(1), due_date: day(2) });
    expect(res.body.data).toMatchObject({ status: 'APPROVED', borrow_date: day(1), due_date: day(2), requested_borrow_date: day(0), requested_due_date: day(3) });
    const [[note]] = await pool.query("SELECT message FROM notifications WHERE reference_type = 'borrowing' AND reference_id = ? AND type = 'APPROVAL'", [created.id]);
    expect(note.message).toContain('perubahan tanggal');
  });
});

describe('laporan kehilangan', () => {
  it('stok baru berubah setelah Admin menyetujui', async () => {
    const item = await makeItem(5);
    const report = await withKey(staff.send('post', `/api/items/${item}/lost`, { quantity: 2, reason: 'Hilang saat acara' }));
    expect(report.status).toBe(201);
    expect(await stock(item)).toEqual({ t: 5, a: 5, d: 0, l: 0 });
    const id = report.body.data.id;
    expect((await staff.get('/api/loss-reports')).body.data.items.some((r) => r.id === id)).toBe(true);
    expect((await staff.send('patch', `/api/loss-reports/${id}/approve`)).status).toBe(403);
    expect((await admin.send('patch', `/api/loss-reports/${id}/approve`)).status).toBe(200);
    expect(await stock(item)).toEqual({ t: 5, a: 3, d: 0, l: 2 });
    expect((await admin.send('patch', `/api/loss-reports/${id}/approve`)).status).toBe(409);
  });

  it('penolakan wajib alasan; stok tidak berubah; saldo dicek lagi saat approval', async () => {
    const item = await makeItem(3);
    const first = (await withKey(staff.send('post', `/api/items/${item}/lost`, { quantity: 3, reason: 'Hilang' }))).body.data.id;
    const second = (await withKey(staff.send('post', `/api/items/${item}/lost`, { quantity: 3, reason: 'Hilang lagi' }))).body.data.id;
    expect((await admin.send('patch', `/api/loss-reports/${first}/reject`, {})).status).toBe(400);
    expect((await admin.send('patch', `/api/loss-reports/${first}/approve`)).status).toBe(200);
    expect((await admin.send('patch', `/api/loss-reports/${second}/approve`)).status).toBe(409); // sisa tersedia 0
    expect((await admin.send('patch', `/api/loss-reports/${second}/reject`, { reason: 'Barang ditemukan' })).body.data.status).toBe('REJECTED');
    expect(await stock(item)).toEqual({ t: 3, a: 0, d: 0, l: 3 });
    const [[n]] = await pool.query("SELECT COUNT(*) n FROM notifications WHERE type = 'LOSS' AND reference_id = ?", [second]);
    expect(n.n).toBeGreaterThan(0);
  });
});

describe('password', () => {
  it('ganti password: password lama diverifikasi, sesi lain berakhir', async () => {
    const email = `ganti-${run}@uji.local`;
    await pool.query("INSERT INTO users (name, email, password_hash, role, status) VALUES ('Ganti', ?, '-', 'PEMINJAM', 'ACTIVE')", [email]);
    const { createUser } = await import('../../src/services/auth.service.js');
    await pool.query('DELETE FROM users WHERE email = ?', [email]);
    await createUser(pool, { name: 'Ganti', email, password: 'Password123' }, 'PEMINJAM', 'ACTIVE');
    const first = await csrfAgent();
    const second = await csrfAgent();
    const t1 = (await first.post('/api/auth/login', { email, password: 'Password123' })).body.data.csrfToken;
    await second.post('/api/auth/login', { email, password: 'Password123' });
    const change = (body) => first.agent.patch('/api/auth/password').set('X-CSRF-Token', t1).send(body);
    expect((await change({ current_password: 'salah', new_password: 'BaruBanget123' })).status).toBe(400);
    expect((await change({ current_password: 'Password123', new_password: 'Password123' })).status).toBe(400);
    expect((await change({ current_password: 'Password123', new_password: 'BaruBanget123' })).status).toBe(200);
    expect((await first.agent.get('/api/auth/me')).status).toBe(200);
    expect((await second.agent.get('/api/auth/me')).status).toBe(401);
    expect((await (await csrfAgent()).post('/api/auth/login', { email, password: 'BaruBanget123' })).status).toBe(200);
  });

  it('reset lewat OTP: respons sama untuk email tak dikenal, OTP satu kali pakai', async () => {
    const email = `lupa-${run}@uji.local`;
    const { createUser } = await import('../../src/services/auth.service.js');
    await createUser(pool, { name: 'Lupa', email, password: 'Password123' }, 'PEMINJAM', 'ACTIVE');
    const c = await csrfAgent();
    const unknown = await c.post('/api/auth/forgot-password', { email: `tidakada-${run}@uji.local` });
    const known = await c.post('/api/auth/forgot-password', { email });
    expect([unknown.status, known.status]).toEqual([200, 200]);
    expect(unknown.body).toEqual(known.body);
    expect(outbox.some((m) => m.to === `tidakada-${run}@uji.local`)).toBe(false);
    const otp = outbox.findLast((m) => m.to === email).text.match(/\d{6}/)[0];

    expect((await c.post('/api/auth/verify-otp', { email, otp: otp === '000000' ? '111111' : '000000' })).status).toBe(400);
    const verified = await c.post('/api/auth/verify-otp', { email, otp });
    expect(verified.status).toBe(200);
    const token = verified.body.data.reset_token;
    expect((await c.post('/api/auth/reset-password', { email, reset_token: 'a'.repeat(64), password: 'PasswordBaru1' })).status).toBe(400);
    expect((await c.post('/api/auth/reset-password', { email, reset_token: token, password: 'PasswordBaru1' })).status).toBe(200);
    expect((await c.post('/api/auth/reset-password', { email, reset_token: token, password: 'PasswordLain1' })).status).toBe(400);
    expect((await c.post('/api/auth/verify-otp', { email, otp })).status).toBe(400);
    expect((await (await csrfAgent()).post('/api/auth/login', { email, password: 'PasswordBaru1' })).status).toBe(200);
  });

  it('terlalu banyak OTP salah membatalkan kode', async () => {
    const email = `brute-${run}@uji.local`;
    const { createUser } = await import('../../src/services/auth.service.js');
    await createUser(pool, { name: 'Brute', email, password: 'Password123' }, 'PEMINJAM', 'ACTIVE');
    const c = await csrfAgent();
    await c.post('/api/auth/forgot-password', { email });
    const otp = outbox.findLast((m) => m.to === email).text.match(/\d{6}/)[0];
    const wrong = otp === '123456' ? '654321' : '123456';
    for (let i = 0; i < 6; i++) await c.post('/api/auth/verify-otp', { email, otp: wrong });
    expect((await c.post('/api/auth/verify-otp', { email, otp })).status).toBe(400);
  });
});

describe('riwayat login, peminjam, foto, bukti, dashboard', () => {
  it('riwayat login mencatat sukses dan gagal; hanya Admin', async () => {
    const email = `hist-${run}@uji.local`;
    const { createUser } = await import('../../src/services/auth.service.js');
    await createUser(pool, { name: 'Hist', email, password: 'Password123' }, 'PEMINJAM', 'ACTIVE');
    const c = await csrfAgent();
    await c.post('/api/auth/login', { email, password: 'salah' });
    await c.post('/api/auth/login', { email, password: 'Password123' });
    const rows = (await admin.get(`/api/login-history?q=${email}`)).body.data.items;
    expect(rows.map((r) => r.success).sort()).toEqual([0, 1]);
    expect(rows[0]).toMatchObject({ email, role: 'PEMINJAM' });
    expect((await staff.get('/api/login-history')).status).toBe(403);
  });

  it('daftar peminjam untuk Petugas (baca saja)', async () => {
    expect((await staff.get('/api/borrowers')).body.data.items.every((u) => !('password_hash' in u))).toBe(true);
    expect((await borrower.get('/api/borrowers')).status).toBe(403);
  });

  it('foto profil: unggah, lihat, hapus; isi palsu ditolak', async () => {
    const attach = (who, buf) => who.send('post', '/api/auth/me/avatar').attach('image', buf, 'a.png');
    expect((await attach(borrower, Buffer.from('bukan gambar'))).status).toBe(400);
    const up = await attach(borrower, png);
    expect(up.status).toBe(200);
    files.push(up.body.data.avatar_path);
    expect((await borrower.get('/api/auth/me/avatar')).status).toBe(200);
    expect((await borrower.get('/api/auth/me')).body.data.user.avatar_path).toBe(up.body.data.avatar_path);
    expect((await borrower.send('delete', '/api/auth/me/avatar')).status).toBe(200);
    expect((await borrower.get('/api/auth/me/avatar')).status).toBe(404);
  });

  it('bukti pengembalian: Petugas unggah, pemilik boleh lihat, peminjam lain tidak', async () => {
    const item = await makeItem(2);
    const loan = (await borrower.send('post', '/api/borrowings', loanBody(item))).body.data;
    await admin.send('patch', `/api/borrowings/${loan.id}/approve`);
    const back = await withKey(staff.send('post', '/api/returns', { borrowing_id: loan.id, items: [{ borrowing_detail_id: loan.items[0].id, quantity: 1, condition: 'DAMAGED' }] }));
    const [[detail]] = await pool.query('SELECT x.id FROM return_details x WHERE x.return_id = ?', [back.body.data.id]);
    const url = `/api/return-details/${detail.id}/evidence`;
    expect((await borrower.send('post', url).attach('image', png, 'b.png')).status).toBe(403);
    const up = await staff.send('post', url).attach('image', png, 'b.png');
    expect(up.status).toBe(200);
    files.push(up.body.data.evidence_path);
    expect((await borrower.get(url)).status).toBe(200);
    expect((await other.get(url)).status).toBe(404);
  });

  it('dashboard: pengembalian hari ini, grafik kategori, nama penerima stok masuk', async () => {
    const summary = (await staff.get('/api/dashboard/summary')).body.data;
    expect(summary.returns_today).toBeGreaterThanOrEqual(1);
    const charts = (await admin.get('/api/dashboard/charts')).body.data;
    expect(charts).toHaveProperty('categories');
    expect(charts).toHaveProperty('monthly_returns');
    const item = await makeItem(1);
    await withKey(staff.send('post', '/api/stock-receipts', { source_type: 'GRANT', received_date: day(0), items: [{ item_id: item, quantity: 1 }] }));
    expect((await staff.get('/api/stock-receipts?limit=1')).body.data.items[0].received_by_name).toBe('PETUGAS');
  });
});
