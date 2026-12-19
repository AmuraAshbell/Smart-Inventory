import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
import { pool } from '../../src/config/db.js';

afterAll(() => pool.end());

describe('setup', () => {
  it('health 200 saat DB aktif', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('health 503 saat DB gagal', async () => {
    const spy = vi.spyOn(pool, 'query').mockRejectedValueOnce(new Error('down'));
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    spy.mockRestore();
  });

  it('route tidak ada: 404 JSON', async () => {
    const res = await request(app).get('/api/tidak-ada');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('JSON rusak: 400 tanpa stack trace', async () => {
    const res = await request(app).post('/api/x').set('Content-Type', 'application/json').send('{');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('SyntaxError');
  });
});
