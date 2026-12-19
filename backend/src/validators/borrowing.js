import { z } from 'zod';
import { schemas } from './index.js';

export const borrowing = {
  create: z
    .strictObject({
      borrow_date: z.iso.date(),
      due_date: z.iso.date(),
      purpose: z.string().trim().min(3).max(1000),
      notes: z.string().trim().max(500).optional(),
      items: z
        .array(
          z.strictObject({
            item_id: schemas.id,
            quantity: z.number().int().min(1).max(10000),
            notes: z.string().trim().max(500).optional(),
          }),
        )
        .min(1)
        .max(20),
    })
    .refine((v) => v.due_date >= v.borrow_date, {
      path: ['due_date'],
      message: 'due_date tidak boleh sebelum borrow_date',
    })
    .refine((v) => new Set(v.items.map((i) => i.item_id)).size === v.items.length, {
      path: ['items'],
      message: 'Barang tidak boleh ganda',
    }),
  list: z.object({
    page: schemas.list.shape.page,
    limit: schemas.list.shape.limit,
    status: z
      .enum(['PENDING', 'APPROVED', 'REJECTED', 'PARTIALLY_RETURNED', 'RETURNED', 'COMPLETED', 'CANCELLED'])
      .optional(),
  }),
};
