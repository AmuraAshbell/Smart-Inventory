import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const transport = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    })
  : null;

// Tanpa SMTP (non-production): pesan ditulis ke konsol dan ke outbox agar bisa diuji.
export const outbox = [];

export async function sendMail({ to, subject, text }) {
  if (transport) return transport.sendMail({ from: env.smtp.from, to, subject, text });
  if (env.production) throw new Error('SMTP belum dikonfigurasi');
  outbox.push({ to, subject, text });
  console.log(`[EMAIL DEV] ke ${to}\n${subject}\n${text}`);
  return undefined;
}
