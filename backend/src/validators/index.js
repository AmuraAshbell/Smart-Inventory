import { z } from 'zod';
import { AppError } from '../utils/index.js';

const name = z.string().trim().min(2).max(100);
const email = z.string().trim().toLowerCase().max(150).pipe(z.email());
const phone = z.string().trim().regex(/^[0-9+\- ]{6,20}$/).nullable().optional();
// bcrypt hanya membaca 72 byte pertama.
const password = z.string().min(8).refine((v) => Buffer.byteLength(v) <= 72, 'Maksimal 72 byte');

export const schemas = {
  register: z.strictObject({ name, email, password, phone }),
  login: z.strictObject({ email, password: z.string().min(1).max(200), remember: z.boolean().optional() }),
  profile: z.strictObject({ name, phone }),
  staff: z.strictObject({ name, email, password, phone, role: z.enum(['ADMIN', 'PETUGAS']) }),
  reject: z.strictObject({ reason: z.string().trim().min(3).max(255) }),
  status: z.strictObject({ status: z.enum(['ACTIVE', 'INACTIVE']) }),
  id: z.coerce.number().int().positive(),
  list: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    role: z.enum(['ADMIN', 'PETUGAS', 'PEMINJAM']).optional(),
    status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'INACTIVE']).optional(),
  }),
};

export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw new AppError(400, 'Input tidak valid', errors);
  }
  return result.data;
}
