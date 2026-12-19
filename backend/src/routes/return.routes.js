import * as c from '../controllers/return.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';

const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];

export function returnRoutes(router) {
  router.get('/returns', requireAuth, c.list);
  router.post('/returns', staff, c.create);
  for (const kind of ['damage', 'lost', 'repair']) router.post(`/items/:id/${kind}`, staff, c.record(kind));
}
