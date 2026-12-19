import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  ...env.db,
  connectionLimit: 10,
  timezone: '+07:00', // Asia/Jakarta
  dateStrings: ['DATE'],
});

pool.on('connection', (conn) => conn.query("SET time_zone = '+07:00'"));
