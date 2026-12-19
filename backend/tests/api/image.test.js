import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { unlink } from 'node:fs/promises';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { loginAs } from '../helpers.js';

const run = Date.now();
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
let staff, borrower, url, itemId;

beforeAll(async () => {
  staff = await loginAs('PETUGAS', run);
  borrower = await loginAs('PEMINJAM', run);
  const [c] = await pool.query('INSERT INTO categories (name) VALUES (?)', [`Img ${run}`]);
  const [i] = await pool.query('INSERT INTO items (item_code, name, category_id) VALUES (?, ?, ?)', [`I-${run}`, 'Foto', c.insertId]);
  itemId = i.insertId;
  url = `/api/items/${itemId}/image`;
});
afterAll(async () => {
  const [[item]] = await pool.query('SELECT image_path FROM items WHERE id = ?', [itemId]);
  if (item.image_path) await unlink(new URL(`../../uploads/${item.image_path}`, import.meta.url)).catch(() => {});
  await sessionStore.close();
  await pool.end();
});

const send = (who, buffer) => who.send('post', url).attach('image', buffer, 'foto.png');

describe('upload gambar', () => {
  it('menerima PNG dan menampilkannya', async () => {
    expect((await send(staff, png)).status).toBe(200);
    expect((await borrower.get(url)).status).toBe(200);
  });
  it('menolak isi palsu, file besar, dan Peminjam', async () => {
    expect((await send(staff, Buffer.from('<script></script>'))).status).toBe(400);
    expect((await send(staff, Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]))).status).toBe(400);
    expect((await send(borrower, png)).status).toBe(403);
  });
});
