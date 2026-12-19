import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { AppError, transaction, logActivity } from '../utils/index.js';
import { getSettings } from './settings.service.js';

const today = async (db) => (await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d"))[0][0].d;

const log = (db, actor, action, id, ip) => logActivity(db, actor.id, action, id, ip, 'borrowing');

const notifyBorrower = (db, row, message) =>
  db.execute(
    `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
     VALUES (?, 'APPROVAL', 'Status peminjaman', ?, 'borrowing', ?)`,
    [row.user_id, `${row.borrowing_code}: ${message}`, row.id],
  );

export async function list({ page, limit, status }, actor) {
  const where = [];
  const params = [];
  if (actor.role === 'PEMINJAM') {
    where.push('b.user_id = ?');
    params.push(actor.id);
  }
  if (status) {
    where.push('b.status = ?');
    params.push(status);
  }
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM borrowings b ${sql}`, params);
  const [items] = await pool.query(
    `SELECT b.*, u.name AS borrower_name FROM borrowings b JOIN users u ON u.id = b.user_id
     ${sql} ORDER BY b.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { items, page, limit, total };
}

export async function detail(id, actor, db = pool) {
  const [[row]] = await db.query(
    'SELECT b.*, u.name AS borrower_name FROM borrowings b JOIN users u ON u.id = b.user_id WHERE b.id = ?',
    [id],
  );
  if (!row || (actor.role === 'PEMINJAM' && row.user_id !== actor.id)) {
    throw new AppError(404, 'Peminjaman tidak ditemukan');
  }
  const [items] = await db.query(
    `SELECT d.id, d.item_id, i.item_code, i.name, d.quantity, d.notes,
       CAST(COALESCE((SELECT SUM(r.quantity) FROM return_details r WHERE r.borrowing_detail_id = d.id), 0) AS UNSIGNED)
         AS returned_quantity
     FROM borrowing_details d JOIN items i ON i.id = d.item_id WHERE d.borrowing_id = ? ORDER BY d.id`,
    [id],
  );
  return { ...row, items };
}

export const create = (input, actor, ip) =>
  transaction(async (db) => {
    // Kunci baris peminjam sebelum pembacaan apa pun: dua pengajuan bersamaan diproses bergantian
    // dan hitungan peminjaman aktif selalu melihat data terbaru.
    await db.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [actor.id]);
    const now = await today(db);
    if (input.borrow_date < now) throw new AppError(400, 'borrow_date tidak boleh di masa lalu');

    const rules = await getSettings(db);
    const [[gap]] = await db.query('SELECT DATEDIFF(?, ?) AS advance, DATEDIFF(?, ?) AS span', [input.borrow_date, now, input.due_date, input.borrow_date]);
    if (gap.advance < rules.min_advance_days) throw new AppError(400, `Pengajuan minimal ${rules.min_advance_days} hari sebelum tanggal mulai`);
    if (gap.span > rules.max_borrow_days) throw new AppError(400, `Durasi peminjaman maksimal ${rules.max_borrow_days} hari`);
    const [[{ running }]] = await db.execute(
      "SELECT COUNT(*) AS running FROM borrowings WHERE user_id = ? AND status IN ('PENDING', 'APPROVED', 'PARTIALLY_RETURNED')",
      [actor.id],
    );
    if (running >= rules.max_active_borrowings) {
      throw new AppError(409, `Batas ${rules.max_active_borrowings} peminjaman aktif atau menunggu sudah tercapai`);
    }

    const ids = input.items.map((i) => i.item_id);
    const [active] = await db.query("SELECT id FROM items WHERE id IN (?) AND status = 'ACTIVE'", [ids]);
    if (active.length !== ids.length) throw new AppError(400, 'Ada barang yang tidak tersedia di katalog');

    // Kode final memakai id agar unik tanpa tabrakan antar request.
    const [result] = await db.execute(
      'INSERT INTO borrowings (borrowing_code, user_id, borrow_date, due_date, purpose, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [randomUUID(), actor.id, input.borrow_date, input.due_date, input.purpose, input.notes ?? null],
    );
    const id = result.insertId;
    const code = `PJM-${now.replaceAll('-', '')}-${String(id).padStart(4, '0')}`;
    await db.execute('UPDATE borrowings SET borrowing_code = ? WHERE id = ?', [code, id]);
    await db.query('INSERT INTO borrowing_details (borrowing_id, item_id, quantity, notes) VALUES ?', [
      input.items.map((i) => [id, i.item_id, i.quantity, i.notes ?? null]),
    ]);
    await db.execute(
      `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
       SELECT id, 'BORROWING', 'Permintaan peminjaman', ?, 'borrowing', ? FROM users
       WHERE role IN ('ADMIN', 'PETUGAS') AND status = 'ACTIVE'`,
      [`${code} dari ${actor.name} menunggu persetujuan`, id],
    );
    await log(db, actor, 'REQUEST_BORROWING', id, ip);
    return detail(id, actor, db);
  });

// Kunci baris peminjaman: keputusan bersamaan diproses satu per satu.
async function lockPending(db, id, ownerId = null) {
  const [[row]] = await db.execute('SELECT * FROM borrowings WHERE id = ? FOR UPDATE', [id]);
  if (!row || (ownerId && row.user_id !== ownerId)) throw new AppError(404, 'Peminjaman tidak ditemukan');
  if (row.status !== 'PENDING') throw new AppError(409, `Peminjaman sudah diproses (${row.status})`);
  return row;
}

export const approve = (id, dates, actor, ip) =>
  transaction(async (db) => {
    const row = await lockPending(db, id);
    const now = await today(db);
    const borrowDate = dates.borrow_date ?? row.borrow_date;
    const dueDate = dates.due_date ?? row.due_date;
    const changed = borrowDate !== row.borrow_date || dueDate !== row.due_date;
    if (dueDate < now) throw new AppError(409, 'Tanggal kembali sudah lewat. Tolak permintaan ini atau ubah tanggalnya.');
    if (changed) {
      const rules = await getSettings(db);
      const [[gap]] = await db.query('SELECT DATEDIFF(?, ?) AS span', [dueDate, borrowDate]);
      if (borrowDate < now) throw new AppError(400, 'Tanggal mulai tidak boleh di masa lalu');
      if (gap.span < 0) throw new AppError(400, 'Tanggal kembali tidak boleh sebelum tanggal mulai');
      if (gap.span > rules.max_borrow_days) throw new AppError(400, `Durasi peminjaman maksimal ${rules.max_borrow_days} hari`);
      await db.execute(
        `UPDATE borrowings SET borrow_date = ?, due_date = ?,
           requested_borrow_date = COALESCE(requested_borrow_date, ?), requested_due_date = COALESCE(requested_due_date, ?) WHERE id = ?`,
        [borrowDate, dueDate, row.borrow_date, row.due_date, id],
      );
      await log(db, actor, 'CHANGE_BORROWING_DATES', id, ip);
    }
    const [[borrower]] = await db.execute('SELECT status FROM users WHERE id = ?', [row.user_id]);
    if (borrower.status !== 'ACTIVE') throw new AppError(409, 'Akun peminjam tidak aktif');

    // Urutan item_id yang sama mencegah deadlock.
    const [details] = await db.execute(
      'SELECT item_id, quantity FROM borrowing_details WHERE borrowing_id = ? ORDER BY item_id',
      [id],
    );
    for (const { item_id: itemId, quantity } of details) {
      const [[item]] = await db.execute(
        'SELECT name, status, available_stock FROM items WHERE id = ? FOR UPDATE',
        [itemId],
      );
      if (item.status !== 'ACTIVE') throw new AppError(409, `${item.name} sudah diarsipkan`);
      if (item.available_stock < quantity) {
        throw new AppError(409, `Stok ${item.name} tidak cukup (tersedia ${item.available_stock})`);
      }
      await db.execute(
        'UPDATE items SET available_stock = available_stock - ?, borrowed_stock = borrowed_stock + ? WHERE id = ?',
        [quantity, quantity, itemId],
      );
      await db.execute(
        `INSERT INTO stock_movements
           (item_id, user_id, movement_type, quantity, from_bucket, to_bucket, reference_type, reference_id)
         VALUES (?, ?, 'BORROW', ?, 'AVAILABLE', 'BORROWED', 'borrowing', ?)`,
        [itemId, actor.id, quantity, id],
      );
    }
    await db.execute(
      "UPDATE borrowings SET status = 'APPROVED', approved_by = ?, approved_at = NOW() WHERE id = ?",
      [actor.id, id],
    );
    await notifyBorrower(db, row, changed ? `disetujui dengan perubahan tanggal: mulai ${borrowDate}, kembali ${dueDate}` : 'disetujui');
    await log(db, actor, 'APPROVE_BORROWING', id, ip);
    return detail(id, actor, db);
  });

export const reject = (id, reason, actor, ip) =>
  transaction(async (db) => {
    const row = await lockPending(db, id);
    await db.execute("UPDATE borrowings SET status = 'REJECTED', rejection_reason = ? WHERE id = ?", [reason, id]);
    await notifyBorrower(db, row, `ditolak. ${reason}`);
    await log(db, actor, 'REJECT_BORROWING', id, ip);
    return detail(id, actor, db);
  });

export const cancel = (id, actor, ip) =>
  transaction(async (db) => {
    await lockPending(db, id, actor.id);
    await db.execute("UPDATE borrowings SET status = 'CANCELLED' WHERE id = ?", [id]);
    await log(db, actor, 'CANCEL_BORROWING', id, ip);
    return detail(id, actor, db);
  });
