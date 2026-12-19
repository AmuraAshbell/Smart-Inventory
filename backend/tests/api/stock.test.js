import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs } from '../helpers.js';

const run = Date.now();
let admin, staff, borrower, categoryId, seq = 0;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

async function makeItem() {
  const [r] = await pool.query('INSERT INTO items (item_code, name, category_id) VALUES (?, ?, ?)', [
    `S${seq++}-${run}`, 'Barang', categoryId,
  ]);
  return r.insertId;
}
const post = (who, url, body, key = randomUUID()) => who.send('post', url, body).set('Idempotency-Key', key);
const receipt = (...items) => ({
  source_type: 'PURCHASE',
  received_date: today(),
  items: items.map(([item_id, quantity]) => ({ item_id, quantity })),
});
const stock = async (id) =>
  (await pool.query('SELECT total_stock t, available_stock a, damaged_stock d FROM items WHERE id = ?', [id]))[0][0];

beforeAll(async () => {
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
  const [r] = await pool.query('INSERT INTO categories (name) VALUES (?)', [`Stok ${run}`]);
  categoryId = r.insertId;
});
afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('stok', () => {
  it('penerimaan menambah total dan tersedia, tercatat di riwayat', async () => {
    const item = await makeItem();
    expect((await post(staff, '/api/stock-receipts', receipt([item, 10]))).status).toBe(201);
    expect(await stock(item)).toEqual({ t: 10, a: 10, d: 0 });
    const history = (await staff.get(`/api/items/${item}/stock-history`)).body.data;
    expect(history.items[0]).toMatchObject({ movement_type: 'IN', quantity: 10, to_bucket: 'AVAILABLE' });
    expect(history.items[0].actor_name).toBeTruthy();
  });

  it('retry dengan key sama tidak menggandakan stok', async () => {
    const item = await makeItem();
    const key = randomUUID();
    const first = await post(staff, '/api/stock-receipts', receipt([item, 5]), key);
    const retry = await post(staff, '/api/stock-receipts', receipt([item, 5]), key);
    expect(retry.status).toBe(201);
    expect(retry.body.data).toEqual(first.body.data);
    expect((await post(staff, '/api/stock-receipts', receipt([item, 9]), key)).status).toBe(409);
    expect((await stock(item)).t).toBe(5);
  });

  it('dua request bersamaan dengan key sama: stok masuk sekali', async () => {
    const item = await makeItem();
    const key = randomUUID();
    const res = await Promise.all([1, 2].map(() => post(admin, '/api/stock-receipts', receipt([item, 4]), key)));
    expect(res.map((r) => r.status)).toEqual([201, 201]);
    expect(res[0].body.data.id).toBe(res[1].body.data.id);
    expect((await stock(item)).t).toBe(4);
  });

  it('gagal: rollback seluruhnya dan key boleh dipakai ulang', async () => {
    const item = await makeItem();
    const key = randomUUID();
    expect((await post(admin, '/api/stock-receipts', receipt([item, 3], [999999, 1]), key)).status).toBe(404);
    expect((await stock(item)).t).toBe(0);
    expect((await post(admin, '/api/stock-receipts', receipt([item, 3]), key)).status).toBe(201);
  });

  it('adjustment: Admin saja, wajib alasan, saldo tidak negatif', async () => {
    const item = await makeItem();
    await post(admin, '/api/stock-receipts', receipt([item, 5]));
    const body = { item_id: item, direction: 'DECREASE', bucket: 'AVAILABLE', quantity: 2, reason: 'Salah hitung' };
    const url = '/api/stock-adjustments';
    expect((await post(staff, url, body)).status).toBe(403);
    expect((await post(admin, url, { ...body, reason: undefined })).status).toBe(400);
    expect((await post(admin, url, { ...body, bucket: 'BORROWED' })).status).toBe(400);
    expect((await post(admin, url, { ...body, quantity: 6 })).status).toBe(409);
    expect((await post(admin, url, body)).status).toBe(201);
    expect(await stock(item)).toEqual({ t: 3, a: 3, d: 0 });
    const [[log]] = await pool.query("SELECT COUNT(*) n FROM activity_logs WHERE action = 'ADJUST_STOCK' AND entity_id = ?", [item]);
    expect(log.n).toBe(1);
  });

  it('retry damage tidak tercatat dua kali; key wajib', async () => {
    const item = await makeItem();
    await post(admin, '/api/stock-receipts', receipt([item, 5]));
    const key = randomUUID();
    const body = { quantity: 2, reason: 'Pecah' };
    await post(staff, `/api/items/${item}/damage`, body, key);
    await post(staff, `/api/items/${item}/damage`, body, key);
    expect(await stock(item)).toEqual({ t: 5, a: 3, d: 2 });
    expect((await staff.send('post', `/api/items/${item}/damage`, body)).status).toBe(400);
  });

  it('Peminjam ditolak', async () => {
    const item = await makeItem();
    expect((await post(borrower, '/api/stock-receipts', receipt([item, 1]))).status).toBe(403);
    expect((await borrower.get(`/api/items/${item}/stock-history`)).status).toBe(403);
  });
});
