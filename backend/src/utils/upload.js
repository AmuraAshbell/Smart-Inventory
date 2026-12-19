import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AppError } from './index.js';

export const uploadDir = fileURLToPath(new URL('../../uploads/', import.meta.url));

const receive = (field) =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 } }).single(field);

export const imageUpload = (field = 'image') => {
  const middleware = receive(field);
  return (req, res, next) =>
    middleware(req, res, (err) => next(err ? new AppError(400, 'Upload gagal. Maksimal 1 file, 2 MB.') : undefined));
};

// Jenis file ditentukan dari isi, bukan nama atau header dari client.
function extension(b) {
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export async function saveImage(file) {
  const ext = file && extension(file.buffer);
  if (!ext) throw new AppError(400, 'File harus JPG, PNG, atau WEBP');
  const name = `${randomUUID()}.${ext}`;
  await mkdir(uploadDir, { recursive: true });
  await writeFile(uploadDir + name, file.buffer);
  return name;
}

export const removeImage = (name) => (name ? unlink(uploadDir + name).catch(() => {}) : undefined);

export const sendImage = (res, next, name) => {
  if (!name) return next(new AppError(404, 'Gambar tidak ada'));
  return res.sendFile(name, { root: uploadDir }, (err) => err && next(new AppError(404, 'Gambar tidak ada')));
};
