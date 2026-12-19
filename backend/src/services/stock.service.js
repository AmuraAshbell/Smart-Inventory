import { pool } from '../config/db.js';
import { AppError, logActivity } from '../utils/index.js';

const columns = { AVAILABLE: 'available_stock', DAMAGED: 'damaged_stock', LOST: 'lost_stock' };

async function lockItem(db, id) {
  const [[item]] = await db.execute('SELECT * FROM items WHERE id = ? FOR UPDATE', [id]);
  if (!item) throw new AppError(404, 'Barang tidak ditemukan');
  return item;
}

export async function receive(db, input, actor, ip) {
  const [[now]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d");
  if (input.received_date > now.d) throw new AppError(400, 'received_date tidak boleh di masa depan');

  const [result] = await db.execute(
    `INSERT INTO stock_receipts (receipt_code, received_by, source_type, source_name, received_date, notes)
     VALUES (UUID(), ?, ?, ?, ?, ?)`,
    [actor.id, input.source_type, input.source_name ?? null, input.received_date, input.notes ?? null],
  );
  const id = result.insertId;
  const code = `STK-${now.d.replaceAll('-', '')}-${String(id).padStart(4, '0')}`;
  await db.execute('UPDATE stock_receipts SET receipt_code = ? WHERE id = ?', [code, id]);

  for (const line of [...input.items].sort((a, b) => a.item_id - b.item_id)) {
    const item = await lockItem(db, line.item_id);
    if (item.status !== 'ACTIVE') throw new AppError(409, `${item.name} sudah diarsipkan`);
    await db.execute('INSERT INTO stock_receipt_details (receipt_id, item_id, quantity, notes) VALUES (?, ?, ?, ?)', [
      id, item.id, line.quantity, line.notes ?? null,
    ]);
    await db.execute(
      'UPDATE items SET total_stock = total_stock + ?, available_stock = available_stock + ? WHERE id = ?',
      [line.quantity, line.quantity, item.id],
    );
    await db.execute(
      `INSERT INTO stock_movements (item_id, user_id, movement_type, quantity, to_bucket, reference_type, reference_id, notes)
       VALUES (?, ?, 'IN', ?, 'AVAILABLE', 'stock_receipt', ?, ?)`,
      [item.id, actor.id, line.quantity, id, line.notes ?? null],
    );
  }
  await logActivity(db, actor.id, 'CREATE_RECEIPT', id, ip, 'stock_receipt');
  return { id, receipt_code: code };
}

export async function adjust(db, { item_id: itemId, direction, bucket, quantity, reason }, actor, ip) {
  const item = await lockItem(db, itemId);
  const column = columns[bucket];
  const up = direction === 'INCREASE';
  if (!up && item[column] < quantity) throw new AppError(409, `Saldo ${bucket} tidak cukup (${item[column]})`);
  const op = up ? '+' : '-';
  await db.execute(
    `UPDATE items SET total_stock = total_stock ${op} ?, ${column} = ${column} ${op} ? WHERE id = ?`,
    [quantity, quantity, itemId],
  );
  await db.execute(
    `INSERT INTO stock_movements (item_id, user_id, movement_type, quantity, from_bucket, to_bucket, notes)
     VALUES (?, ?, 'ADJUSTMENT', ?, ?, ?, ?)`,
    [itemId, actor.id, quantity, up ? null : bucket, up ? bucket : null, reason],
  );
  await logActivity(db, actor.id, 'ADJUST_STOCK', itemId, ip, 'item');
  return lockItem(db, itemId);
}

export async function receipts({ page, limit }) {
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM stock_receipts');
  const [items] = await pool.query(
    `SELECT r.*, u.name AS received_by_name FROM stock_receipts r JOIN users u ON u.id = r.received_by
     ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [limit, (page - 1) * limit],
  );
  if (items.length) {
    const [lines] = await pool.query('SELECT * FROM stock_receipt_details WHERE receipt_id IN (?) ORDER BY id', [
      items.map((r) => r.id),
    ]);
    for (const row of items) row.items = lines.filter((l) => l.receipt_id === row.id);
  }
  return { items, page, limit, total };
}

export async function history(itemId, { page, limit }) {
  const [[item]] = await pool.execute('SELECT id FROM items WHERE id = ?', [itemId]);
  if (!item) throw new AppError(404, 'Barang tidak ditemukan');
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM stock_movements WHERE item_id = ?', [itemId]);
  const [items] = await pool.query(
    `SELECT m.*, u.name AS actor_name FROM stock_movements m JOIN users u ON u.id = m.user_id
     WHERE m.item_id = ? ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    [itemId, limit, (page - 1) * limit],
  );
  return { items, page, limit, total };
}
