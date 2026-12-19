import { AppError } from '../utils/index.js';

const column = {
  AVAILABLE: 'available_stock',
  BORROWED: 'borrowed_stock',
  DAMAGED: 'damaged_stock',
  LOST: 'lost_stock',
};

// Pindahkan saldo antar bucket (total tetap) dan catat movement. Panggil di dalam transaksi.
export async function moveStock(db, { itemId, userId, type, quantity, from, to, refType = null, refId = null, notes = null }) {
  const [[item]] = await db.execute('SELECT * FROM items WHERE id = ? FOR UPDATE', [itemId]);
  if (!item) throw new AppError(404, 'Barang tidak ditemukan');
  if (item[column[from]] < quantity) {
    throw new AppError(409, `Saldo ${from} ${item.name} tidak cukup (${item[column[from]]})`);
  }
  await db.execute(
    `UPDATE items SET ${column[from]} = ${column[from]} - ?, ${column[to]} = ${column[to]} + ? WHERE id = ?`,
    [quantity, quantity, itemId],
  );
  await db.execute(
    `INSERT INTO stock_movements
       (item_id, user_id, movement_type, quantity, from_bucket, to_bucket, reference_type, reference_id, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [itemId, userId, type, quantity, from, to, refType, refId, notes],
  );
}
