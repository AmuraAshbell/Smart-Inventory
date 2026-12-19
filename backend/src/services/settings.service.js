import { pool } from '../config/db.js';
import { transaction, logActivity } from '../utils/index.js';

export async function getSettings(db = pool) {
  const [rows] = await db.query('SELECT setting_key AS k, setting_value AS v FROM settings');
  return Object.fromEntries(rows.map((r) => [r.k, r.v]));
}

export const updateSettings = (values, actor, ip) =>
  transaction(async (db) => {
    for (const [key, value] of Object.entries(values)) {
      await db.execute('UPDATE settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?', [value, actor.id, key]);
    }
    await logActivity(db, actor.id, 'UPDATE_SETTINGS', null, ip, 'settings');
    return getSettings(db);
  });
