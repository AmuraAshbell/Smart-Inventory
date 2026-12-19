import { pool } from '../config/db.js';
import { AppError } from '../utils/index.js';

const MAX_ROWS = 5000;

export const reports = {
  inventory: {
    title: 'Laporan Inventaris',
    columns: ['Kode', 'Nama', 'Kategori', 'Lokasi', 'Total', 'Tersedia', 'Dipinjam', 'Rusak', 'Hilang', 'Status'],
    sql: `SELECT i.item_code, i.name, c.name AS category, l.name AS location, i.total_stock, i.available_stock,
            i.borrowed_stock, i.damaged_stock, i.lost_stock, i.status
          FROM items i JOIN categories c ON c.id = i.category_id LEFT JOIN locations l ON l.id = i.location_id`,
    order: 'i.name, i.id',
    date: null,
  },
  borrowings: {
    title: 'Laporan Peminjaman',
    columns: ['Kode', 'Peminjam', 'Tgl Pinjam', 'Jatuh Tempo', 'Status', 'Disetujui Oleh', 'Barang'],
    sql: `SELECT b.borrowing_code, u.name, b.borrow_date, b.due_date, b.status, a.name AS approver,
            (SELECT GROUP_CONCAT(CONCAT(i.name, ' x', d.quantity) SEPARATOR ', ')
             FROM borrowing_details d JOIN items i ON i.id = d.item_id WHERE d.borrowing_id = b.id) AS items
          FROM borrowings b JOIN users u ON u.id = b.user_id LEFT JOIN users a ON a.id = b.approved_by`,
    order: 'b.borrow_date, b.id',
    date: 'b.borrow_date',
  },
  returns: {
    title: 'Laporan Pengembalian',
    columns: ['Kode', 'Peminjaman', 'Waktu', 'Penerima', 'Barang', 'Jumlah', 'Kondisi'],
    sql: `SELECT r.return_code, b.borrowing_code, DATE_FORMAT(r.returned_at, '%Y-%m-%d %H:%i') AS at,
            u.name AS receiver, i.name, x.quantity, x.condition_status
          FROM return_details x JOIN returns r ON r.id = x.return_id JOIN borrowings b ON b.id = r.borrowing_id
          JOIN users u ON u.id = r.received_by JOIN borrowing_details d ON d.id = x.borrowing_detail_id
          JOIN items i ON i.id = d.item_id`,
    order: 'r.returned_at, x.id',
    date: 'DATE(r.returned_at)',
  },
  'stock-movements': {
    title: 'Laporan Pergerakan Stok',
    columns: ['Waktu', 'Kode', 'Barang', 'Jenis', 'Jumlah', 'Dari', 'Ke', 'Petugas', 'Catatan'],
    sql: `SELECT DATE_FORMAT(m.created_at, '%Y-%m-%d %H:%i') AS at, i.item_code, i.name, m.movement_type,
            m.quantity, m.from_bucket, m.to_bucket, u.name AS actor, m.notes
          FROM stock_movements m JOIN items i ON i.id = m.item_id JOIN users u ON u.id = m.user_id`,
    order: 'm.created_at, m.id',
    date: 'DATE(m.created_at)',
  },
};

export async function build(name, { from, to }) {
  const report = reports[name];
  const where = [];
  const params = [];
  if (report.date && from) {
    where.push(`${report.date} >= ?`);
    params.push(from);
  }
  if (report.date && to) {
    where.push(`${report.date} <= ?`);
    params.push(to);
  }
  const [rows] = await pool.query({
    sql: `${report.sql} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${report.order} LIMIT ${MAX_ROWS + 1}`,
    values: params,
    rowsAsArray: true,
  });
  if (rows.length > MAX_ROWS) throw new AppError(400, `Data lebih dari ${MAX_ROWS} baris. Persempit filter.`);
  return { title: report.title, columns: report.columns, rows };
}
