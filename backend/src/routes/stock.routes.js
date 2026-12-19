import * as c from '../controllers/stock.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';

const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];

export function stockRoutes(router) {
  router.get('/stock-receipts', staff, c.receipts);
  router.post('/stock-receipts', staff, c.receive);
  router.post('/stock-adjustments', requireAuth, requireRole('ADMIN'), c.adjust);
  router.get('/items/:id/stock-history', staff, c.history);
}
