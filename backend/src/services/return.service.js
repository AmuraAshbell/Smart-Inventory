import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { AppError, logActivity } from '../utils/index.js';
import { moveStock } from './stock.js';

const move = {
  GOOD: { type: 'RETURN', to: 'AVAILABLE' },
  DAMAGED: { type: 'DAMAGE', to: 'DAMAGED' },
  LOST: { type: 'LOST', to: 'LOST' },
};

export async function create(db, input, actor, ip) {
  // Kunci peminjaman: dua pengembalian bersamaan diproses bergantian.
  const [[borrowing]] = await db.execute('SELECT * FROM borrowings WHERE id = ? FOR UPDATE', [input.borrowing_id]);
  if (!borrowing) throw new AppError(404, 'Peminjaman tidak ditemukan');
  if (!['APPROVED', 'PARTIALLY_RETURNED'].includes(borrowing.status)) {
    throw new AppError(409, `Peminjaman tidak dapat dikembalikan (${borrowing.status})`);
  }

  const [rows] = await db.execute(
    `SELECT d.id, d.item_id,
       d.quantity - COALESCE((SELECT SUM(r.quantity) FROM return_details r WHERE r.borrowing_detail_id = d.id), 0)
         AS outstanding
     FROM borrowing_details d WHERE d.borrowing_id = ?`,
    [borrowing.id],
  );
  const details = new Map(rows.map((r) => [r.id, { itemId: r.item_id, left: Number(r.outstanding) }]));
  const lines = input.items.map((line) => {
    const detail = details.get(line.borrowing_detail_id);
    if (!detail) throw new AppError(400, 'Detail bukan milik peminjaman ini');
    detail.left -= line.quantity;
    if (detail.left < 0) throw new AppError(409, 'Jumlah melebihi sisa pinjaman');
    return { ...line, itemId: detail.itemId };
  });

  const [result] = await db.execute(
    'INSERT INTO returns (return_code, borrowing_id, received_by, notes) VALUES (?, ?, ?, ?)',
    [randomUUID(), borrowing.id, actor.id, input.notes ?? null],
  );
  const id = result.insertId;
  const [[{ d }]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y%m%d') AS d");
  const code = `RTR-${d}-${String(id).padStart(4, '0')}`;
  await db.execute('UPDATE returns SET return_code = ? WHERE id = ?', [code, id]);

  // Urutan item_id yang sama dengan approval mencegah deadlock.
  for (const line of lines.sort((a, b) => a.itemId - b.itemId)) {
    await db.execute(
      'INSERT INTO return_details (return_id, borrowing_detail_id, quantity, condition_status, notes) VALUES (?, ?, ?, ?, ?)',
      [id, line.borrowing_detail_id, line.quantity, line.condition, line.notes ?? null],
    );
    await moveStock(db, {
      ...move[line.condition],
      itemId: line.itemId,
      userId: actor.id,
      quantity: line.quantity,
      from: 'BORROWED',
      refType: 'return',
      refId: id,
      notes: line.notes ?? null,
    });
  }

  let status = 'PARTIALLY_RETURNED';
  if ([...details.values()].every((x) => x.left === 0)) {
    const [[{ lost }]] = await db.execute(
      `SELECT COUNT(*) AS lost FROM return_details r JOIN returns h ON h.id = r.return_id
       WHERE h.borrowing_id = ? AND r.condition_status = 'LOST'`,
      [borrowing.id],
    );
    status = lost ? 'COMPLETED' : 'RETURNED';
  }
  await db.execute('UPDATE borrowings SET status = ? WHERE id = ?', [status, borrowing.id]);
  await db.execute(
    `INSERT INTO notifications (user_id, type, title, message, reference_type, reference_id)
     VALUES (?, 'RETURN', 'Pengembalian dicatat', ?, 'return', ?)`,
    [borrowing.user_id, `${code} untuk ${borrowing.borrowing_code}`, id],
  );
  await logActivity(db, actor.id, 'CREATE_RETURN', id, ip, 'return');
  return { id, return_code: code, borrowing_id: borrowing.id, borrowing_status: status };
}

export async function list({ page, limit, borrowing_id: borrowingId }, actor) {
  const where = [];
  const params = [];
  if (actor.role === 'PEMINJAM') {
    where.push('b.user_id = ?');
    params.push(actor.id);
  }
  if (borrowingId) {
    where.push('r.borrowing_id = ?');
    params.push(borrowingId);
  }
  const from = `FROM returns r JOIN borrowings b ON b.id = r.borrowing_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from}`, params);
  const [items] = await pool.query(
    `SELECT r.*, b.borrowing_code ${from} ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  if (items.length) {
    const [lines] = await pool.query('SELECT * FROM return_details WHERE return_id IN (?) ORDER BY id', [
      items.map((r) => r.id),
    ]);
    for (const item of items) item.items = lines.filter((l) => l.return_id === item.id);
  }
  return { items, page, limit, total };
}
