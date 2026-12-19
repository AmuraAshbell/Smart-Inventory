import { controller } from '../controllers/master.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';

const staff = [requireAuth, requireRole('ADMIN', 'PETUGAS')];

export function masterRoutes(router) {
  for (const table of ['categories', 'locations', 'items']) {
    const c = controller(table);
    router.get(`/${table}`, requireAuth, c.list);
    router.post(`/${table}`, staff, c.create);
    // Sesuai TDS 9.4: detail barang untuk semua role, kategori/lokasi hanya staf.
    router.get(`/${table}/:id`, table === 'items' ? requireAuth : staff, c.detail);
    router.patch(`/${table}/:id`, staff, c.update);
    // DELETE = arsip. Barang diarsipkan lewat PATCH status.
    if (table !== 'items') router.delete(`/${table}/:id`, staff, c.archive);
  }
}
