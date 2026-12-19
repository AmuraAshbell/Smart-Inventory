import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs } from '../helpers.js';

const run = Date.now();
let admin, staff, borrower;
const names = ['inventory', 'borrowings', 'returns', 'stock-movements'];
const binary = (res, done) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

beforeAll(async () => {
  admin = await loginAs('ADMIN', run);
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
});
afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('dashboard dan laporan', () => {
  it('ringkasan sesuai role', async () => {
    const a = (await admin.get('/api/dashboard/summary')).body.data;
    const s = (await staff.get('/api/dashboard/summary')).body.data;
    const b = (await borrower.get('/api/dashboard/summary')).body.data;
    expect(a).toHaveProperty('pending_users');
    expect(s).toHaveProperty('stock');
    expect(s).not.toHaveProperty('pending_users');
    expect(b).not.toHaveProperty('stock');
    expect(b.borrowings).toEqual({});
    expect((await borrower.get('/api/dashboard/charts')).body.data).not.toHaveProperty('top_items');
    expect((await admin.get('/api/dashboard/charts')).status).toBe(200);
  });

  it('Peminjam ditolak; Petugas boleh laporan tapi bukan activity log', async () => {
    for (const name of names) {
      expect((await borrower.get(`/api/reports/${name}?format=xlsx`)).status).toBe(403);
      expect((await staff.get(`/api/reports/${name}`)).status).toBe(200);
    }
    expect((await staff.get('/api/activity-logs')).status).toBe(403);
    expect((await admin.get('/api/activity-logs')).status).toBe(200);
  });

  it('export PDF dan Excel untuk semua laporan', async () => {
    for (const name of names) {
      const pdf = await admin.get(`/api/reports/${name}?format=pdf`).buffer(true).parse(binary);
      expect(pdf.status).toBe(200);
      expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
      const xlsx = await admin.get(`/api/reports/${name}?format=xlsx`).buffer(true).parse(binary);
      expect(xlsx.status).toBe(200);
      expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
    }
  });

  it('filter tanggal dan validasi', async () => {
    const empty = await admin.get('/api/reports/stock-movements?from=2000-01-01&to=2000-01-02');
    expect(empty.body.data.total).toBe(0);
    expect((await admin.get('/api/reports/borrowings?from=2026-02-02&to=2026-01-01')).status).toBe(400);
    expect((await admin.get('/api/reports/borrowings?from=abc')).status).toBe(400);
  });
});
