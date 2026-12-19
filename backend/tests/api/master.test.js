import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs } from '../helpers.js';

const run = Date.now();
let admin, staff, borrower, categoryId, locationId, itemId;

beforeAll(async () => {
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
});
afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('master data', () => {
  it('Admin dan Petugas bisa membuat data; stok barang awal 0', async () => {
    const category = await admin.send('post', '/api/categories', { name: `Elektronik ${run}` });
    const location = await staff.send('post', '/api/locations', { name: 'Lab', room_code: `L${run}` });
    expect([category.status, location.status]).toEqual([201, 201]);
    categoryId = category.body.data.id;
    locationId = location.body.data.id;

    const item = await staff.send('post', '/api/items', {
      item_code: `BRG-${run}`, name: 'Laptop', category_id: categoryId, location_id: locationId,
    });
    expect(item.status).toBe(201);
    expect(item.body.data.total_stock).toBe(0);
    itemId = item.body.data.id;
  });

  it('Peminjam hanya bisa melihat', async () => {
    expect((await borrower.get('/api/items')).status).toBe(200);
    expect((await borrower.send('post', '/api/categories', { name: 'X1' })).status).toBe(403);
    expect((await borrower.send('patch', `/api/items/${itemId}`, { name: 'Ubah' })).status).toBe(403);
    expect((await borrower.send('delete', `/api/locations/${locationId}`)).status).toBe(403);
  });

  it('stok tidak bisa diisi atau diubah lewat CRUD', async () => {
    const patch = await admin.send('patch', `/api/items/${itemId}`, { total_stock: 10, available_stock: 10 });
    const post = await admin.send('post', '/api/items', {
      item_code: `X-${run}`, name: 'Curang', category_id: categoryId, available_stock: 5,
    });
    expect([patch.status, post.status]).toEqual([400, 400]);
    expect((await admin.get(`/api/items/${itemId}`)).body.data.total_stock).toBe(0);
  });

  it('validasi: kode ganda, kategori tidak ada, PATCH kosong', async () => {
    const base = { item_code: `BRG-${run}`, name: 'Dobel', category_id: categoryId };
    expect((await admin.send('post', '/api/items', base)).status).toBe(409);
    expect((await admin.send('post', '/api/items', { ...base, item_code: `Y-${run}`, category_id: 999999 })).status).toBe(400);
    expect((await admin.send('patch', `/api/items/${itemId}`, {})).status).toBe(400);
  });

  it('search, filter, pagination', async () => {
    const res = await admin.get(`/api/items?q=BRG-${run}&category_id=${categoryId}&limit=1`);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.items[0].id).toBe(itemId);
    expect((await admin.get('/api/items?q=%25')).body.data.total).toBe(0);
    expect((await admin.get('/api/items?limit=1000')).status).toBe(400);
  });

  it('arsip ditolak jika masih dipakai atau dipinjam', async () => {
    expect((await staff.send('delete', `/api/categories/${categoryId}`)).status).toBe(409);
    await pool.query('UPDATE items SET total_stock = 1, borrowed_stock = 1 WHERE id = ?', [itemId]);
    expect((await staff.send('patch', `/api/items/${itemId}`, { status: 'ARCHIVED' })).status).toBe(409);
    await pool.query('UPDATE items SET total_stock = 0, borrowed_stock = 0 WHERE id = ?', [itemId]);
  });

  it('arsip: tidak hilang dari DB, tersembunyi dari Peminjam', async () => {
    expect((await staff.send('patch', `/api/items/${itemId}`, { status: 'ARCHIVED' })).status).toBe(200);
    expect((await borrower.get(`/api/items/${itemId}`)).status).toBe(404);
    expect((await borrower.get(`/api/items?q=BRG-${run}&status=ARCHIVED`)).body.data.total).toBe(0);
    expect((await staff.send('delete', `/api/categories/${categoryId}`)).status).toBe(200);
    // Barang tidak bisa diaktifkan jika kategorinya diarsipkan.
    expect((await staff.send('patch', `/api/items/${itemId}`, { status: 'ACTIVE' })).status).toBe(400);
  });
});
