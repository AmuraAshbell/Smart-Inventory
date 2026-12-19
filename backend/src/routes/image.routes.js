import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { parse, schemas } from '../validators/index.js';
import { AppError, ok, logActivity } from '../utils/index.js';
import { imageUpload, saveImage, removeImage, sendImage } from '../utils/upload.js';

async function findItem(req) {
  const [[item]] = await pool.execute('SELECT id, image_path FROM items WHERE id = ?', [parse(schemas.id, req.params.id)]);
  if (!item) throw new AppError(404, 'Barang tidak ditemukan');
  return item;
}

export function imageRoutes(router) {
  router.post('/items/:id/image', requireAuth, requireRole('ADMIN', 'PETUGAS'), imageUpload(), async (req, res) => {
    const item = await findItem(req);
    const filename = await saveImage(req.file);
    await pool.execute('UPDATE items SET image_path = ? WHERE id = ?', [filename, item.id]);
    await removeImage(item.image_path);
    await logActivity(pool, req.user.id, 'UPLOAD_IMAGE', item.id, req.ip, 'item');
    ok(res, { image_path: filename }, 'Gambar disimpan');
  });

  router.get('/items/:id/image', requireAuth, async (req, res, next) => sendImage(res, next, (await findItem(req)).image_path));
}
