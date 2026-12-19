// Kategori dan lokasi.
import { AppError, transaction, logActivity } from '../utils/index.js';
import * as crud from './crud.js';

const meta = {
  categories: { entity: 'category', itemColumn: 'category_id' },
  locations: { entity: 'location', itemColumn: 'location_id' },
};

export const create = (table, data, actor, ip) =>
  transaction(async (db) => {
    const id = await crud.insert(db, table, data);
    await logActivity(db, actor.id, 'CREATE', id, ip, meta[table].entity);
    return crud.find(db, table, id);
  });

export const update = (table, id, data, actor, ip) =>
  transaction(async (db) => {
    await crud.find(db, table, id, true);
    if (data.status === 'ARCHIVED') {
      const [[{ used }]] = await db.query(
        `SELECT COUNT(*) AS used FROM items WHERE ${meta[table].itemColumn} = ? AND status = 'ACTIVE'`,
        [id],
      );
      if (used) throw new AppError(409, `Masih dipakai ${used} barang aktif`);
    }
    await crud.update(db, table, id, data);
    const action = data.status === 'ARCHIVED' ? 'ARCHIVE' : 'UPDATE';
    await logActivity(db, actor.id, action, id, ip, meta[table].entity);
    return crud.find(db, table, id);
  });
