import { z } from 'zod';
import { schemas } from './index.js';

const quantity = z.number().int().min(1).max(10000);
const notes = z.string().trim().max(500).optional();
const reason = z.string().trim().min(3).max(500);

export const returns = {
  create: z.strictObject({
    borrowing_id: schemas.id,
    notes,
    items: z
      .array(
        z.strictObject({
          borrowing_detail_id: schemas.id,
          quantity,
          condition: z.enum(['GOOD', 'DAMAGED', 'LOST']),
          notes,
        }),
      )
      .min(1)
      .max(60)
      .refine(
        (v) => new Set(v.map((i) => `${i.borrowing_detail_id}:${i.condition}`)).size === v.length,
        'Detail dengan kondisi yang sama tidak boleh ganda',
      ),
  }),
  list: z.object({
    page: schemas.list.shape.page,
    limit: schemas.list.shape.limit,
    borrowing_id: schemas.id.optional(),
  }),
};

export const condition = {
  damage: z.strictObject({ quantity, reason }),
  lost: z.strictObject({ quantity, reason, from: z.enum(['AVAILABLE', 'DAMAGED']).default('AVAILABLE') }),
  repair: z.strictObject({ quantity, reason }),
};
