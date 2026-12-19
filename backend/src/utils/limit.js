import { rateLimit } from 'express-rate-limit';

export const limiter = (windowMs, limit, extra = {}) =>
  rateLimit({
    windowMs,
    limit,
    ...extra,
    message: { success: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.', errors: [] },
  });
