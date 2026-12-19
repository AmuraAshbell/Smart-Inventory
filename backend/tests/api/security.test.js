// QA: keamanan dan alur lengkap end-to-end.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { app } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs } from '../helpers.js';

const run = Date.now();
let admin, staff, borrower;
beforeAll(async () => {
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
});
afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('keamanan', () => {
  it('semua data butuh login', async () => {
    const urls = ['users', 'items', 'categories', 'borrowings', 'returns', 'notifications', 'stock-receipts',
      'dashboard/summary', 'reports/inventory', 'activity-logs', 'items/1/image'];
    for (const url of urls) expect((await request(app).get(`/api/${url}`)).status, url).toBe(401);
  });

  it('cookie HttpOnly, header keamanan, tanpa password hash', async () => {
    const res = await request(app).get('/api/auth/csrf');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect(res.headers['content-security-policy']).toBeTruthy();
    expect(JSON.stringify((await admin.get('/api/users')).body)).not.toContain('password_hash');
  });

  it('input SQL injection diperlakukan sebagai teks', async () => {
    const evil = encodeURIComponent("' OR 1=1; DROP TABLE users; --");
    expect((await admin.get(`/api/items?q=${evil}`)).body.data.total).toBe(0);
    expect((await admin.get(`/api/items/${evil}`)).status).toBe(400);
    expect((await admin.get('/api/users')).status).toBe(200);
  });

  it('file di luar folder frontend tidak bisa diambil', async () => {
    for (const url of ['/.env', '/../backend/.env', '/%2e%2e/backend/.env']) {
      expect((await request(app).get(url)).status, url).toBeGreaterThanOrEqual(400);
    }
  });

  it('alur lengkap: master, stok, pinjam, kembali, laporan', async () => {
    const key = () => ['Idempotency-Key', randomUUID()];
    const category = (await staff.send('post', '/api/categories', { name: `E2E ${run}` })).body.data;
    const item = (await staff.send('post', '/api/items', { item_code: `E-${run}`, name: 'Proyektor', category_id: category.id })).body.data;
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    await staff.send('post', '/api/stock-receipts', { source_type: 'GRANT', received_date: today, items: [{ item_id: item.id, quantity: 3 }] }).set(...key());
    const loan = (await borrower.send('post', '/api/borrowings', { borrow_date: today, due_date: today, purpose: 'Rapat', items: [{ item_id: item.id, quantity: 2 }] })).body.data;
    expect((await staff.send('patch', `/api/borrowings/${loan.id}/approve`)).status).toBe(200);
    const back = await staff.send('post', '/api/returns', { borrowing_id: loan.id, items: [{ borrowing_detail_id: loan.items[0].id, quantity: 2, condition: 'GOOD' }] }).set(...key());
    expect(back.body.data.borrowing_status).toBe('RETURNED');
    expect((await admin.get(`/api/items/${item.id}`)).body.data).toMatchObject({ total_stock: 3, available_stock: 3, borrowed_stock: 0 });
    const report = (await admin.get('/api/reports/borrowings')).body.data;
    expect(report.rows.some((r) => r[0] === loan.borrowing_code)).toBe(true);
  });
});
