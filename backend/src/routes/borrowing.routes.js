import * as c from '../controllers/borrowing.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';

const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];
const borrower = [requireAuth, requireRole('PEMINJAM')];

export function borrowingRoutes(router) {
  router.get('/borrowings', requireAuth, c.list);
  router.post('/borrowings', borrower, c.create);
  router.get('/borrowings/:id', requireAuth, c.detail);
  router.patch('/borrowings/:id/approve', staff, c.approve);
  router.patch('/borrowings/:id/reject', staff, c.reject);
  router.patch('/borrowings/:id/cancel', borrower, c.cancel);
}
