import { z } from 'zod';
import { pool } from '../config/db.js';
import * as dashboard from '../services/dashboard.service.js';
import { reports, build } from '../services/report.service.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { parse, schemas } from '../validators/index.js';
import { ok, logActivity } from '../utils/index.js';
import { toPdf, toXlsx } from '../utils/export.js';

const reportQuery = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    format: z.enum(['json', 'pdf', 'xlsx']).default('json'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { path: ['to'], message: 'to sebelum from' });

const logQuery = z.object({ page: schemas.list.shape.page, limit: schemas.list.shape.limit });

const types = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function reportRoutes(router) {
  router.get('/dashboard/summary', requireAuth, async (req, res) => ok(res, await dashboard.summary(req.user)));
  router.get('/dashboard/charts', requireAuth, async (req, res) => ok(res, await dashboard.charts(req.user)));

  const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];
  for (const name of Object.keys(reports)) {
    router.get(`/reports/${name}`, staff, async (req, res) => {
      const query = parse(reportQuery, req.query);
      const data = await build(name, query);
      if (query.format === 'json') return ok(res, { ...data, total: data.rows.length });

      const period = query.from || query.to ? `Periode ${query.from ?? '...'} s/d ${query.to ?? '...'}` : 'Semua data';
      const file = query.format === 'pdf' ? await toPdf(data, period) : await toXlsx(data);
      await logActivity(pool, req.user.id, `EXPORT_${query.format.toUpperCase()}`, null, req.ip, name);
      res.type(types[query.format]).attachment(`laporan-${name}.${query.format}`).send(file);
    });
  }

  router.get('/activity-logs', requireAuth, requireRole('ADMIN'), async (req, res) => {
    const { page, limit } = parse(logQuery, req.query);
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM activity_logs');
    const [items] = await pool.query(
      `SELECT l.*, u.name AS actor_name FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.id DESC LIMIT ? OFFSET ?`,
      [limit, (page - 1) * limit],
    );
    ok(res, { items, page, limit, total });
  });
}
