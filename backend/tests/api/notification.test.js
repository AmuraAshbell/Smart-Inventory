import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { pool } from '../../src/config/db.js';
import { sessionStore } from '../../src/config/session.js';
import { runReminders } from '../../src/jobs/reminders.js';
import { loginAs, setSetting } from '../helpers.js';

const run = Date.now();
let admin, borrower, other, borrowerId, id;

const count = async (type, userId = null) =>
  (await pool.query(
    `SELECT COUNT(*) n FROM notifications WHERE reference_type = 'borrowing' AND reference_id = ? AND type = ?
     ${userId ? 'AND user_id = ?' : ''}`,
    [id, type, ...(userId ? [userId] : [])],
  ))[0][0].n;

beforeAll(async () => {
  await setSetting('max_active_borrowings', 1000);
  admin = await loginAs('ADMIN', run);
  borrower = await loginAs('PEMINJAM', run);
  other = await loginAs('PEMINJAM', run + 1);
  borrowerId = (await borrower.get('/api/auth/me')).body.data.user.id;
  // Tanggal jauh di masa depan agar tidak tercampur data lain.
  const [r] = await pool.query(
    `INSERT INTO borrowings (borrowing_code, user_id, borrow_date, due_date, purpose, status)
     VALUES (?, ?, '2090-01-01', '2090-01-10', 'Uji', 'APPROVED')`,
    [`N-${run}`, borrowerId],
  );
  id = r.insertId;
});
afterAll(async () => {
  await setSetting('max_active_borrowings', 5);
  await pool.query("DELETE FROM notifications WHERE type IN ('DUE_REMINDER', 'OVERDUE')");
  await pool.query('DELETE FROM borrowings WHERE id = ?', [id]);
  await sessionStore.close();
  await pool.end();
});

describe('notifikasi', () => {
  it('pengingat hanya H-1 dan tidak ganda', async () => {
    await runReminders('2090-01-08');
    expect(await count('DUE_REMINDER')).toBe(0);
    await runReminders('2090-01-09');
    await runReminders('2090-01-09');
    expect(await count('DUE_REMINDER')).toBe(1);
  });

  it('overdue setelah due_date, sekali per hari per penerima', async () => {
    await runReminders('2090-01-10');
    expect(await count('OVERDUE')).toBe(0);
    await runReminders('2090-01-11');
    await runReminders('2090-01-11');
    expect(await count('OVERDUE', borrowerId)).toBe(1);
    expect(await count('OVERDUE')).toBeGreaterThan(1); // Admin ikut menerima
    await runReminders('2090-01-12');
    expect(await count('OVERDUE', borrowerId)).toBe(2);
  });

  it('selesai dikembalikan: tidak ada overdue baru', async () => {
    await pool.query("UPDATE borrowings SET status = 'RETURNED' WHERE id = ?", [id]);
    await runReminders('2090-01-13');
    expect(await count('OVERDUE', borrowerId)).toBe(2);
  });

  it('hanya milik sendiri; tandai dibaca', async () => {
    const list = (await borrower.get('/api/notifications?is_read=false')).body.data;
    expect(list.unread_count).toBe(3);
    const first = list.items[0].id;
    expect((await other.send('patch', `/api/notifications/${first}/read`)).status).toBe(404);
    expect((await admin.send('patch', `/api/notifications/${first}/read`)).status).toBe(404);
    expect((await borrower.send('patch', `/api/notifications/${first}/read`)).body.data.is_read).toBe(1);
    expect((await borrower.send('patch', '/api/notifications/read-all')).body.data.updated).toBe(2);
    expect((await borrower.get('/api/notifications')).body.data.unread_count).toBe(0);
  });
});
