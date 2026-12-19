import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs, setSetting } from '../helpers.js';

const run = Date.now();
let admin, staff, borrower, other, categoryId, seq = 0;

const date = (offset) =>
  new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

async function makeItem(stock) {
  const [r] = await pool.query(
    'INSERT INTO items (item_code, name, category_id, total_stock, available_stock) VALUES (?, ?, ?, ?, ?)',
    [`P${seq++}-${run}`, 'Barang', categoryId, stock, stock],
  );
  return r.insertId;
}
const payload = (...items) => ({
  borrow_date: date(0),
  due_date: date(3),
  purpose: 'Praktikum',
  items: items.map(([item_id, quantity]) => ({ item_id, quantity })),
});
const request = async (...items) =>
  (await borrower.send('post', '/api/borrowings', payload(...items))).body.data.id;
const approve = (who, id) => who.send('patch', `/api/borrowings/${id}/approve`);
const stock = async (id) =>
  (await pool.query('SELECT available_stock a, borrowed_stock b, total_stock t FROM items WHERE id = ?', [id]))[0][0];

beforeAll(async () => {
  await setSetting('max_active_borrowings', 1000);
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
  other = await loginAs('PEMINJAM', run + 1);
  const [r] = await pool.query('INSERT INTO categories (name) VALUES (?)', [`Pinjam ${run}`]);
  categoryId = r.insertId;
});
afterAll(async () => {
  await setSetting('max_active_borrowings', 5);
  await sessionStore.close();
  await pool.end();
});

describe('peminjaman', () => {
  it('PENDING tidak mengurangi stok; approval Petugas memindahkan stok', async () => {
    const item = await makeItem(5);
    const id = await request([item, 2]);
    expect(await stock(item)).toEqual({ a: 5, b: 0, t: 5 });

    const res = await approve(staff, id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.approved_by).toBeTruthy();
    expect(res.body.data.approved_at).toBeTruthy();
    expect(res.body.data.borrowing_code).toMatch(/^PJM-\d{8}-\d{4,}$/);
    expect(await stock(item)).toEqual({ a: 3, b: 2, t: 5 });
    const [moves] = await pool.query("SELECT * FROM stock_movements WHERE reference_type = 'borrowing' AND reference_id = ?", [id]);
    expect(moves).toHaveLength(1);
  });

  it('satu barang kurang: seluruh approval rollback', async () => {
    const [enough, short] = [await makeItem(5), await makeItem(1)];
    const id = await request([enough, 2], [short, 2]);
    expect((await approve(admin, id)).status).toBe(409);
    expect(await stock(enough)).toEqual({ a: 5, b: 0, t: 5 });
    expect((await admin.get(`/api/borrowings/${id}`)).body.data.status).toBe('PENDING');
  });

  it('double approval bersamaan: hanya satu', async () => {
    const item = await makeItem(5);
    const id = await request([item, 2]);
    const res = await Promise.all([approve(admin, id), approve(staff, id)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(item)).toEqual({ a: 3, b: 2, t: 5 });
  });

  it('dua permintaan berebut stok: stok tidak negatif', async () => {
    const item = await makeItem(5);
    const first = await request([item, 3]);
    const second = await request([item, 3]);
    const res = await Promise.all([approve(admin, first), approve(staff, second)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(item)).toEqual({ a: 2, b: 3, t: 5 });
  });

  it('hak akses: approve/reject, kepemilikan, pengajuan', async () => {
    const item = await makeItem(5);
    const id = await request([item, 1]);
    expect((await approve(borrower, id)).status).toBe(403);
    expect((await borrower.send('patch', `/api/borrowings/${id}/reject`, { reason: 'abc' })).status).toBe(403);
    expect((await admin.send('post', '/api/borrowings', payload([item, 1]))).status).toBe(403);
    expect((await other.get(`/api/borrowings/${id}`)).status).toBe(404);
    expect((await other.send('patch', `/api/borrowings/${id}/cancel`)).status).toBe(404);
    expect((await other.get('/api/borrowings')).body.data.total).toBe(0);
  });

  it('reject wajib alasan, stok tetap; cancel hanya PENDING', async () => {
    const item = await makeItem(5);
    const first = await request([item, 1]);
    expect((await staff.send('patch', `/api/borrowings/${first}/reject`, {})).status).toBe(400);
    const res = await staff.send('patch', `/api/borrowings/${first}/reject`, { reason: 'Dipakai ujian' });
    expect(res.body.data.status).toBe('REJECTED');
    expect(res.body.data.approved_by).toBeNull();
    expect((await borrower.send('patch', `/api/borrowings/${first}/cancel`)).status).toBe(409);

    const second = await request([item, 1]);
    expect((await borrower.send('patch', `/api/borrowings/${second}/cancel`)).status).toBe(200);
    expect((await approve(admin, second)).status).toBe(409);
    expect(await stock(item)).toEqual({ a: 5, b: 0, t: 5 });
  });

  it('validasi pengajuan', async () => {
    const item = await makeItem(5);
    const base = payload([item, 1]);
    const bad = [
      { ...base, borrow_date: date(-1) },
      { ...base, due_date: date(-1) },
      { ...base, items: [] },
      payload([item, 0]),
      payload([item, 1], [item, 1]),
      payload([999999, 1]),
      { ...base, approved_by: 1 },
    ];
    for (const body of bad) {
      expect((await borrower.send('post', '/api/borrowings', body)).status).toBe(400);
    }
  });
});
