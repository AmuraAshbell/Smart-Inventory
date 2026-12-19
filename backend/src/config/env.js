import 'dotenv/config';

const isTest = Boolean(process.env.VITEST) || process.argv.includes('--test');
const host = process.env.DB_HOST || '127.0.0.1';

export const env = {
  port: Number(process.env.PORT || 3000),
  production: process.env.NODE_ENV === 'production',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Smart Inventory <no-reply@localhost>',
  },
  sessionSecret: process.env.SESSION_SECRET || (isTest ? 'rahasia-khusus-test-0123456789abcdef' : ''),
  db: {
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    // Test memakai database terpisah agar data asli aman.
    database: isTest
      ? process.env.DB_TEST_NAME || 'smart_inventory_test'
      : process.env.DB_NAME || 'smart_inventory',
    // mysql2: izinkan ambil kunci publik hanya untuk koneksi lokal (loopback).
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(host),
  },
};

// Nama database dipakai langsung di SQL, jadi batasi karakternya.
if (!/^[A-Za-z0-9_]+$/.test(env.db.database)) throw new Error('DB_NAME tidak valid');
