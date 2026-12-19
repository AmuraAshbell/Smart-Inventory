// Rusak, hilang, dan perbaikan di luar peminjaman.
import { logActivity } from '../utils/index.js';
import { moveStock } from './stock.js';
import * as loss from './loss.service.js';

const rules = {
  damage: { type: 'DAMAGE', from: 'AVAILABLE', to: 'DAMAGED' },
  lost: { type: 'LOST', from: 'AVAILABLE', to: 'LOST' },
  repair: { type: 'REPAIR', from: 'DAMAGED', to: 'AVAILABLE' },
};

export async function record(db, kind, itemId, { quantity, reason, from }, actor, ip) {
  if (kind === 'lost') return loss.create(db, itemId, { quantity, reason, from: from ?? 'AVAILABLE' }, actor, ip);
  await moveStock(db, {
    ...rules[kind],
    ...(from && { from }),
    itemId,
    userId: actor.id,
    quantity,
    notes: reason,
  });
  await logActivity(db, actor.id, rules[kind].type, itemId, ip, 'item');
  const [[item]] = await db.execute('SELECT * FROM items WHERE id = ?', [itemId]);
  return item;
}
