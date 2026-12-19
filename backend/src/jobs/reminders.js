import cron from 'node-cron';
import { pool } from '../config/db.js';

// Aman dijalankan berulang: dedupe_key unik + INSERT IGNORE.
// Status APPROVED / PARTIALLY_RETURNED berarti masih ada barang outstanding.
export async function runReminders(today = null) {
  const day = today ?? (await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d"))[0][0].d;
  const insert = 'INSERT IGNORE INTO notifications (user_id, type, title, message, reference_type, reference_id, dedupe_key)';

  // H-1: sekali per peminjaman.
  const [due] = await pool.query(
    `${insert}
     SELECT b.user_id, 'DUE_REMINDER', 'Jatuh tempo besok',
            CONCAT(b.borrowing_code, ' jatuh tempo ', DATE_FORMAT(b.due_date, '%Y-%m-%d')),
            'borrowing', b.id, CONCAT('due:', b.id, ':', DATE_FORMAT(b.due_date, '%Y-%m-%d'))
     FROM borrowings b
     WHERE b.status IN ('APPROVED', 'PARTIALLY_RETURNED') AND b.due_date = DATE_ADD(?, INTERVAL 1 DAY)`,
    [day],
  );
  // Terlambat: sekali per hari per penerima (peminjam + Admin/Petugas aktif).
  const [overdue] = await pool.query(
    `${insert}
     SELECT u.id, 'OVERDUE', 'Pengembalian terlambat',
            CONCAT(b.borrowing_code, ' lewat jatuh tempo ', DATE_FORMAT(b.due_date, '%Y-%m-%d')),
            'borrowing', b.id, CONCAT('overdue:', b.id, ':', u.id, ':', ?)
     FROM borrowings b
     JOIN users u ON u.id = b.user_id OR (u.role IN ('ADMIN', 'PETUGAS') AND u.status = 'ACTIVE')
     WHERE b.status IN ('APPROVED', 'PARTIALLY_RETURNED') AND b.due_date < ?`,
    [day, day],
  );
  return { due: due.affectedRows, overdue: overdue.affectedRows };
}

const safeRun = () => runReminders().catch((err) => console.error('Job notifikasi gagal:', err.message));

export function startReminderJob() {
  safeRun(); // menyusul jika server mati saat jadwal
  return cron.schedule('0 7 * * *', safeRun, { timezone: 'Asia/Jakarta' });
}
