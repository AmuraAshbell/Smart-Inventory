import { AppError, transaction, logActivity } from '../utils/index.js';
import * as crud from './crud.js';

// Baris kategori/lokasi dikunci agar tidak diarsipkan bersamaan.
async function assertActive(db, table, id, label) {
  if (id === null || id === undefined) return;
  const [[row]] = await db.query(`SELECT status FROM ${table} WHERE id = ? FOR UPDATE`, [id]);
  if (row?.status !== 'ACTIVE') throw new AppError(400, `${label} tidak ditemukan atau diarsipkan`);
}

async function assertRefs(db, item) {
  await assertActive(db, 'categories', item.category_id, 'Kategori');
  await assertActive(db, 'locations', item.location_id, 'Lokasi');
}

export const create = (data, actor, ip) =>
  transaction(async (db) => {
    await assertRefs(db, data);
    const id = await crud.insert(db, 'items', data); // stok awal selalu 0
    await logActivity(db, actor.id, 'CREATE', id, ip, 'item');
    return crud.find(db, 'items', id);
  });

export const update = (id, data, actor, ip) =>
  transaction(async (db) => {
    const current = await crud.find(db, 'items', id, true);
    const next = { ...current, ...data };
    if (data.status === 'ARCHIVED' && current.borrowed_stock > 0) {
      throw new AppError(409, 'Barang masih dipinjam');
    }
    if (data.status === 'ACTIVE') await assertRefs(db, next);
    else await assertRefs(db, data);
    await crud.update(db, 'items', id, data);
    const action = data.status === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE';
    await logActivity(db, actor.id, action, id, ip, 'item');
    return crud.find(db, 'items', id);
  });
