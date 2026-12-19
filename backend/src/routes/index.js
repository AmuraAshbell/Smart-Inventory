import { Router } from 'express';
import { limiter } from '../utils/limit.js';
import * as auth from '../controllers/auth.controller.js';
import * as users from '../controllers/user.controller.js';
import { masterRoutes } from './master.routes.js';
import { borrowingRoutes } from './borrowing.routes.js';
import { returnRoutes } from './return.routes.js';
import { stockRoutes } from './stock.routes.js';
import { notificationRoutes } from './notification.routes.js';
import { reportRoutes } from './report.routes.js';
import { imageRoutes } from './image.routes.js';
import { extraRoutes } from './extra.routes.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';

export const router = Router();

router.get('/auth/csrf', auth.csrf);
router.post('/auth/register', limiter(60 * 60 * 1000, 20), auth.register);
router.post('/auth/login', limiter(15 * 60 * 1000, 10, { skipSuccessfulRequests: true }), auth.login);
router.post('/auth/logout', requireAuth, auth.logout);
router.get('/auth/me', requireAuth, auth.me);
router.patch('/auth/me', requireAuth, auth.updateMe);

const admin = [requireAuth, requireRole('ADMIN')];
router.get('/users', admin, users.list);
router.post('/users', admin, users.create);
router.patch('/users/:id/approve', admin, users.approve);
router.patch('/users/:id/reject', admin, users.reject);
router.patch('/users/:id/status', admin, users.status);

masterRoutes(router);
borrowingRoutes(router);
returnRoutes(router);
stockRoutes(router);
notificationRoutes(router);
reportRoutes(router);
imageRoutes(router);
extraRoutes(router);
