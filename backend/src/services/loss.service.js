import { pool } from '../config/db.js';
import { AppError, transaction, logActivity } from '../utils/index.js';
import { moveStock } from './stock.js';

const bucketColumn = { AVAILABLE: 'available_stock', DAMAGED: 'damaged_stock' };

const notify = (db, userId, title, message, id) =>
  db.execute(
    "INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id) VALUES (?, 'LOSS', ?, ?, 'loss_report', ?)",
    [userId, title, message, id],
  );

// Laporan hanya dicatat. Stok baru berubah setelah Admin menyetujui.
export async function create(db, itemId, { quantity, reason, from }, actor, ip) {
  const [[item]] = await db.execute('SELECT id, name, available_stock, damaged_stock FROM items WHERE id = ? FOR UPDATE', [itemId]);
  if (!item) throw new AppError(404, 'Barang tidak ditemukan');
  if (item[bucketColumn[from]] < quantity) throw new AppError(409, `Saldo ${from} ${item.name} tidak cukup`);

  const [result] = await db.execute(
    'INSERT INTO loss_reports (report_code, item_id, quantity, source_bucket, reason, reported_by) VALUES (UUID(), ?, ?, ?, ?, ?)',
    [itemId, quantity, from, reason, actor.id],
  );
  const id = result.insertId;
  const [[{ d }]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y%m%d') AS d");
  const code = `LST-${d}-${String(id).padStart(4, '0')}`;
  await db.execute('UPDATE loss_reports SET report_code = ? WHERE id = ?', [code, id]);
  await db.execute(
    `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
     SELECT id, 'LOSS', 'Laporan kehilangan', ?, 'loss_report', ? FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'`,
    [`${code}: ${item.name} x${quantity} menunggu persetujuan`, id],
  );
  await logActivity(db, actor.id, 'REPORT_LOSS', id, ip, 'loss_report');
  return { id, report_code: code, status: 'PENDING_APPROVAL' };
}

async function lockPending(db, id) {
  const [[row]] = await db.execute('SELECT * FROM loss_reports WHERE id = ? FOR UPDATE', [id]);
  if (!row) throw new AppError(404, 'Laporan tidak ditemukan');
  if (row.status !== 'PENDING_APPROVAL') throw new AppError(409, `Laporan sudah diproses (${row.status})`);
  return row;
}

export const approve = (id, actor, ip) =>
  transaction(async (db) => {
    const report = await lockPending(db, id);
    await moveStock(db, {
      itemId: report.item_id, userId: actor.id, type: 'LOST', quantity: report.quantity,
      from: report.source_bucket, to: 'LOST', refType: 'loss_report', refId: id, notes: report.reason,
    });
    await db.execute("UPDATE loss_reports SET status = 'APPROVED', decided_by = ?, decided_at = NOW() WHERE id = ?", [actor.id, id]);
    await notify(db, report.reported_by, 'Laporan kehilangan disetujui', `${report.report_code} disetujui`, id);
    await logActivity(db, actor.id, 'APPROVE_LOSS', id, ip, 'loss_report');
    return { id, status: 'APPROVED' };
  });

export const reject = (id, reason, actor, ip) =>
  transaction(async (db) => {
    const report = await lockPending(db, id);
    await db.execute(
      "UPDATE loss_reports SET status = 'REJECTED', decided_by = ?, decided_at = NOW(), rejection_reason = ? WHERE id = ?",
      [actor.id, reason, id],
    );
    await notify(db, report.reported_by, 'Laporan kehilangan ditolak', `${report.report_code} ditolak: ${reason}`, id);
    await logActivity(db, actor.id, 'REJECT_LOSS', id, ip, 'loss_report');
    return { id, status: 'REJECTED' };
  });

export async function list({ page, limit, status }) {
  const where = status ? 'WHERE l.status = ?' : '';
  const params = status ? [status] : [];
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM loss_reports l ${where}`, params);
  const [items] = await pool.query(
    `SELECT l.*, i.name AS item_name, u.name AS reporter_name FROM loss_reports l
     JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.reported_by
     ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { items, page, limit, total };
}
