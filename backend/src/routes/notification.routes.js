import { z } from 'zod';
import * as service from '../services/notification.service.js';
import { requireAuth } from '../middlewares/auth.js';
import { parse, schemas } from '../validators/index.js';
import { ok } from '../utils/index.js';

const query = z.object({
  page: schemas.list.shape.page,
  limit: schemas.list.shape.limit,
  is_read: z.enum(['true', 'false']).optional(),
});

export function notificationRoutes(router) {
  router.get('/notifications', requireAuth, async (req, res) =>
    ok(res, await service.list(req.user.id, parse(query, req.query))));
  router.patch('/notifications/read-all', requireAuth, async (req, res) =>
    ok(res, await service.markAllRead(req.user.id)));
  router.patch('/notifications/:id/read', requireAuth, async (req, res) =>
    ok(res, await service.markRead(req.user.id, parse(schemas.id, req.params.id))));
}
