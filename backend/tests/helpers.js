import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { createUser } from '../src/services/auth.service.js';

export async function loginAs(role, run) {
  const email = `${role.toLowerCase()}-${run}@uji.local`;
  const password = 'Password123';
  await createUser(pool, { name: role, email, password }, role, 'ACTIVE');
  const agent = request.agent(app);
  const first = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
  const login = await agent.post('/api/auth/login').set('X-CSRF-Token', first).send({ email, password });
  const token = login.body.data.csrfToken;
  return {
    get: (url) => agent.get(url),
    send: (method, url, body) => agent[method](url).set('X-CSRF-Token', token).send(body),
  };
}

// Batas peminjaman aktif dinaikkan agar tes yang membuat banyak transaksi tidak terhambat.
export const setSetting = (key, value) =>
  pool.query('UPDATE settings SET setting_value = ? WHERE setting_key = ?', [value, key]);
