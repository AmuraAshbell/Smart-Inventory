import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs, setSetting } from '../helpers.js';
import { randomUUID } from 'node:crypto';

const run = Date.now();
let admin, staff, borrower, other, categoryId, seq = 0;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

async function loan(quantity) {
  const [r] = await pool.query(
    'INSERT INTO items (item_code, name, category_id, total_stock, available_stock) VALUES (?, ?, ?, ?, ?)',
    [`R${seq++}-${run}`, 'Barang', categoryId, quantity, quantity],
  );
  const created = await borrower.send('post', '/api/borrowings', {
    borrow_date: today(), due_date: today(), purpose: 'Praktikum', items: [{ item_id: r.insertId, quantity }],
  });
  const { id, items } = created.body.data;
  await admin.send('patch', `/api/borrowings/${id}/approve`);
  return { id, itemId: r.insertId, detailId: items[0].id };
}
const give = (who, x, quantity, condition = 'GOOD') =>
  who.send('post', '/api/returns', {
    borrowing_id: x.id, items: [{ borrowing_detail_id: x.detailId, quantity, condition }],
  }).set('Idempotency-Key', randomUUID());
const stock = async (id) =>
  (await pool.query(
    'SELECT total_stock t, available_stock a, borrowed_stock b, damaged_stock d, lost_stock l FROM items WHERE id = ?',
    [id],
  ))[0][0];

beforeAll(async () => {
  await setSetting('max_active_borrowings', 1000);
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
  other = await loginAs('PEMINJAM', run + 1);
  const [r] = await pool.query('INSERT INTO categories (name) VALUES (?)', [`Kembali ${run}`]);
  categoryId = r.insertId;
});
afterAll(async () => {
  await setSetting('max_active_borrowings', 5);
  await sessionStore.close();
  await pool.end();
});

describe('pengembalian', () => {
  it('parsial lalu penuh: PARTIALLY_RETURNED -> RETURNED', async () => {
    const x = await loan(5);
    expect((await give(staff, x, 2)).body.data.borrowing_status).toBe('PARTIALLY_RETURNED');
    expect(await stock(x.itemId)).toEqual({ t: 5, a: 2, b: 3, d: 0, l: 0 });
    expect((await give(admin, x, 3, 'DAMAGED')).body.data.borrowing_status).toBe('RETURNED');
    expect(await stock(x.itemId)).toEqual({ t: 5, a: 2, b: 0, d: 3, l: 0 });
    expect((await give(admin, x, 1)).status).toBe(409);
    const detail = (await borrower.get(`/api/borrowings/${x.id}`)).body.data;
    expect(detail.items[0].returned_quantity).toBe(5);
  });

  it('ada LOST: status akhir COMPLETED walau LOST di awal', async () => {
    const x = await loan(3);
    await give(staff, x, 1, 'LOST');
    expect((await give(staff, x, 2)).body.data.borrowing_status).toBe('COMPLETED');
    expect(await stock(x.itemId)).toEqual({ t: 3, a: 2, b: 0, d: 0, l: 1 });
  });

  it('over-return ditolak, tidak ada perubahan', async () => {
    const x = await loan(3);
    expect((await give(admin, x, 4)).status).toBe(409);
    const split = await admin.send('post', '/api/returns', {
      borrowing_id: x.id,
      items: ['GOOD', 'LOST'].map((condition) => ({ borrowing_detail_id: x.detailId, quantity: 2, condition })),
    }).set('Idempotency-Key', randomUUID());
    expect(split.status).toBe(409);
    expect(await stock(x.itemId)).toEqual({ t: 3, a: 0, b: 3, d: 0, l: 0 });
  });

  it('return bersamaan tidak melebihi pinjaman', async () => {
    const x = await loan(3);
    const res = await Promise.all([give(admin, x, 2), give(staff, x, 2)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stock(x.itemId)).toEqual({ t: 3, a: 2, b: 1, d: 0, l: 0 });
  });

  it('hak akses dan detail milik transaksi lain', async () => {
    const [x, y] = [await loan(1), await loan(1)];
    expect((await give(borrower, x, 1)).status).toBe(403);
    expect((await give(admin, { id: x.id, detailId: y.detailId }, 1)).status).toBe(400);
    await give(admin, x, 1);
    expect((await other.get('/api/returns')).body.data.total).toBe(0);
    expect((await borrower.get(`/api/returns?borrowing_id=${x.id}`)).body.data.total).toBe(1);
  });

  it('damage, repair, lost menjaga saldo', async () => {
    const x = await loan(4);
    await give(admin, x, 4);
    const call = (kind, body) =>
      staff.send('post', `/api/items/${x.itemId}/${kind}`, body).set('Idempotency-Key', randomUUID());
    expect((await call('damage', { quantity: 3, reason: 'Layar retak' })).status).toBe(200);
    expect((await call('repair', { quantity: 1, reason: 'Sudah diservis' })).status).toBe(200);
    const report = await call('lost', { quantity: 1, reason: 'Tidak ditemukan', from: 'DAMAGED' });
    expect(report.status).toBe(201);
    // Laporan kehilangan belum mengubah stok sebelum Admin menyetujui.
    expect(await stock(x.itemId)).toEqual({ t: 4, a: 2, b: 0, d: 2, l: 0 });
    expect((await admin.send('patch', `/api/loss-reports/${report.body.data.id}/approve`)).status).toBe(200);
    expect(await stock(x.itemId)).toEqual({ t: 4, a: 2, b: 0, d: 1, l: 1 });
    expect((await call('repair', { quantity: 5, reason: 'Berlebih' })).status).toBe(409);
    expect((await call('damage', { quantity: 1 })).status).toBe(400);
    expect((await borrower.send('post', `/api/items/${x.itemId}/damage`, { quantity: 1, reason: 'abc' })).status).toBe(403);
  });
});
