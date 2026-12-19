import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { pool } from './config/db.js';
import { env } from './config/env.js';
import { sessionMiddleware } from './config/session.js';
import { csrfProtection } from './middlewares/auth.js';
import { AppError } from './utils/index.js';
import { router } from './routes/index.js';

export const app = express();
if (env.production) app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ success: true, message: 'Server dan database berjalan', data: {} });
  } catch (err) {
    console.error(err.message);
    res.status(503).json({ success: false, message: 'Database tidak tersedia', errors: [] });
  }
});

app.use('/api', sessionMiddleware, csrfProtection, router);

// Library frontend disajikan lokal agar sesuai Content-Security-Policy.
const vendor = (path) => express.static(fileURLToPath(new URL(`../node_modules/${path}`, import.meta.url)));
app.use('/vendor/bootstrap', vendor('bootstrap/dist/css'));
app.use('/vendor/chart', vendor('chart.js/dist'));
app.use('/vendor/inter', vendor('@fontsource-variable/inter'));

app.use(express.static(fileURLToPath(new URL('../../frontend', import.meta.url))));

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Tidak ditemukan', errors: [] });
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  let message = status >= 500 ? 'Terjadi kesalahan server' : 'Request tidak valid';
  if (err.code === 'EBADCSRFTOKEN') message = 'Token CSRF tidak valid';
  else if (err instanceof AppError) message = err.message;
  res.status(status).json({ success: false, message, errors: err instanceof AppError ? err.errors : [] });
});
