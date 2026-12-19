import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { createUser } from '../../src/services/auth.service.js';

const run = Date.now();
const mail = (n) => `${n}-${run}@uji.local`;
const password = 'Password123';

async function client() {
  const agent = request.agent(app);
  let token = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
  const send = (method, url, body) => agent[method](url).set('X-CSRF-Token', token).send(body);
  const login = async (email, pass = password) => {
    const res = await send('post', '/api/auth/login', { email, password: pass });
    if (res.status === 200) token = res.body.data.csrfToken;
    return res;
  };
  return { agent, send, login };
}

const register = async (name) =>
  (await client()).send('post', '/api/auth/register', { name, email: mail(name), password });

let admin;
beforeAll(async () => {
  await createUser(pool, { name: 'Admin', email: mail('admin'), password }, 'ADMIN', 'ACTIVE');
  admin = await client();
  await admin.login(mail('admin'));
});
afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('auth', () => {
  let budiId;

  it('register menghasilkan PEMINJAM PENDING, password di-hash', async () => {
    const res = await register('budi');
    expect(res.status).toBe(201);
    budiId = res.body.data.id;
    const [[u]] = await pool.execute('SELECT * FROM users WHERE id = ?', [budiId]);
    expect([u.role, u.status]).toEqual(['PEMINJAM', 'PENDING']);
    expect(u.password_hash).not.toBe(password);
  });

  it('register menolak role dari client dan email ganda', async () => {
    const c = await client();
    const body = { name: 'Jahat', email: mail('jahat'), password, role: 'ADMIN' };
    expect((await c.send('post', '/api/auth/register', body)).status).toBe(400);
    expect((await register('budi')).status).toBe(409);
  });

  it('POST tanpa token CSRF ditolak', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: mail('admin'), password });
    expect(res.status).toBe(403);
  });

  it('PENDING tidak bisa login; setelah approve bisa', async () => {
    const budi = await client();
    expect((await budi.login(mail('budi'))).status).toBe(403);
    expect((await admin.send('patch', `/api/users/${budiId}/approve`)).status).toBe(200);
    expect((await budi.login(mail('budi'))).status).toBe(200);
    expect((await budi.agent.get('/api/auth/me')).body.data.user.role).toBe('PEMINJAM');
    expect((await budi.agent.get('/api/users')).status).toBe(403);

    // Nonaktif: session lama langsung tidak berlaku.
    await admin.send('patch', `/api/users/${budiId}/status`, { status: 'INACTIVE' });
    expect((await budi.agent.get('/api/auth/me')).status).toBe(401);
    expect((await budi.login(mail('budi'))).status).toBe(403);
  });

  it('reject wajib alasan; REJECTED tidak bisa login', async () => {
    const { id } = (await register('sari')).body.data;
    expect((await admin.send('patch', `/api/users/${id}/reject`, {})).status).toBe(400);
    expect((await admin.send('patch', `/api/users/${id}/reject`, { reason: 'Data salah' })).status).toBe(200);
    expect((await (await client()).login(mail('sari'))).status).toBe(403);
  });

  it('dua keputusan bersamaan: hanya satu berhasil', async () => {
    const { id } = (await register('dodi')).body.data;
    const results = await Promise.all([
      admin.send('patch', `/api/users/${id}/approve`),
      admin.send('patch', `/api/users/${id}/reject`, { reason: 'Data salah' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('Admin buat Petugas; Petugas tidak bisa kelola user; logout', async () => {
    const body = { name: 'Petugas', email: mail('petugas'), password, role: 'PETUGAS' };
    expect((await admin.send('post', '/api/users', body)).status).toBe(201);
    const staff = await client();
    expect((await staff.login(mail('petugas'))).status).toBe(200);
    expect((await staff.send('post', '/api/users', body)).status).toBe(403);
    expect((await staff.send('post', '/api/auth/logout')).status).toBe(200);
    expect((await staff.agent.get('/api/auth/me')).status).toBe(401);
  });

  it('"Ingat saya": sesi 30 hari, tanpa itu 8 jam', async () => {
    const hours = async (remember) => {
      const agent = request.agent(app);
      const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
      const res = await agent.post('/api/auth/login').set('X-CSRF-Token', token).send({ email: mail('admin'), password, remember });
      expect(res.status).toBe(200);
      const expires = res.headers['set-cookie'].join(';').match(/Expires=([^;]+)/i)[1];
      return (Date.parse(expires) - Date.now()) / 3600000;
    };
    expect(await hours(false)).toBeLessThan(9);
    expect(await hours(true)).toBeGreaterThan(24 * 29);
  });

  it('login gagal berulang kena rate limit', async () => {
    const c = await client();
    let last;
    for (let i = 0; i < 11; i++) last = await c.login(mail('admin'), 'salah');
    expect(last.status).toBe(429);
  });
});
