import { z } from 'zod';
import { schemas } from './index.js';

const quantity = z.number().int().min(1).max(100000);
const page = { page: schemas.list.shape.page, limit: schemas.list.shape.limit };

export const stock = {
  receipt: z.strictObject({
    source_type: z.enum(['PURCHASE', 'DONATION', 'GRANT', 'OTHER']),
    source_name: z.string().trim().max(150).optional(),
    received_date: z.iso.date(),
    notes: z.string().trim().max(1000).optional(),
    items: z
      .array(z.strictObject({ item_id: schemas.id, quantity, notes: z.string().trim().max(500).optional() }))
      .min(1)
      .max(50)
      .refine((v) => new Set(v.map((i) => i.item_id)).size === v.length, 'Barang tidak boleh ganda'),
  }),
  // BORROWED tidak boleh disesuaikan: nilainya terikat transaksi peminjaman.
  adjustment: z.strictObject({
    item_id: schemas.id,
    direction: z.enum(['INCREASE', 'DECREASE']),
    bucket: z.enum(['AVAILABLE', 'DAMAGED', 'LOST']),
    quantity,
    reason: z.string().trim().min(3).max(500),
  }),
  list: z.object(page),
};
