import { z } from 'zod';
import { schemas } from './index.js';

const password = z.string().min(8).refine((v) => Buffer.byteLength(v) <= 72, 'Maksimal 72 byte');
const email = z.string().trim().toLowerCase().max(150).pipe(z.email());
const quantity = z.number().int().min(1).max(100000);

export const extra = {
  changePassword: z.strictObject({ current_password: z.string().min(1).max(200), new_password: password }),
  forgot: z.strictObject({ email }),
  verifyOtp: z.strictObject({ email, otp: z.string().regex(/^\d{6}$/, 'Kode harus 6 digit') }),
  resetPassword: z.strictObject({ email, reset_token: z.string().regex(/^[a-f0-9]{64}$/), password }),
  approveDates: z.strictObject({ borrow_date: z.iso.date().optional(), due_date: z.iso.date().optional() }),
  settings: z
    .strictObject({
      min_advance_days: z.number().int().min(0).max(30),
      max_borrow_days: z.number().int().min(1).max(365),
      max_active_borrowings: z.number().int().min(1).max(50),
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, 'Tidak ada pengaturan yang diubah'),
  lost: z.strictObject({ quantity, reason: z.string().trim().min(3).max(500), from: z.enum(['AVAILABLE', 'DAMAGED']).default('AVAILABLE') }),
  page: z.object({
    page: schemas.list.shape.page,
    limit: schemas.list.shape.limit,
    q: z.string().trim().max(100).optional(),
    status: z.string().max(30).optional(),
    success: z.enum(['true', 'false']).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  }),
};
