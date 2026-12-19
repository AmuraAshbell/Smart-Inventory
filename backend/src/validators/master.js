import { z } from 'zod';
import { schemas } from './index.js';

const text = (max) => z.string().trim().min(2).max(max);
const description = z.string().trim().max(2000).nullable().optional();
const status = z.enum(['ACTIVE', 'ARCHIVED']);
const count = z.number().int().min(0).max(1_000_000);

// PATCH: semua field opsional, minimal satu. strictObject menolak field lain.
const patchOf = (shape) =>
  z.strictObject({ ...shape, status })
    .partial()
    .refine((v) => Object.keys(v).length > 0, 'Tidak ada data yang diubah');

const category = { name: text(100), description };
const location = {
  name: text(100),
  room_code: z.string().trim().min(1).max(30).nullable().optional(),
  description,
};
// Kolom saldo stok sengaja tidak ada di sini.
const item = {
  item_code: text(50),
  name: text(150),
  category_id: schemas.id,
  location_id: schemas.id.nullable().optional(),
  description,
  minimum_stock: count.optional(),
};

const list = z.object({
  page: schemas.list.shape.page,
  limit: schemas.list.shape.limit,
  q: z.string().trim().max(100).optional(),
  status: status.optional(),
});

export const master = {
  categories: { create: z.strictObject(category), update: patchOf(category) },
  locations: { create: z.strictObject(location), update: patchOf(location) },
  items: { create: z.strictObject(item), update: patchOf(item) },
  list,
  itemList: list.extend({ category_id: schemas.id.optional(), location_id: schemas.id.optional() }),
};
