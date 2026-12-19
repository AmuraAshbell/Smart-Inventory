import { pool } from '../config/db.js';

const rows = async (sql, params = []) => (await pool.query(sql, params))[0];
const byStatus = (list) => Object.fromEntries(list.map((r) => [r.status, r.total]));

export async function summary(actor) {
  const mine = actor.role === 'PEMINJAM';
  const scope = mine ? 'AND user_id = ?' : '';
  const params = mine ? [actor.id] : [];
  const borrowings = await rows(
    `SELECT status, COUNT(*) AS total FROM borrowings WHERE 1 = 1 ${scope} GROUP BY status`,
    params,
  );
  const [{ overdue }] = await rows(
    `SELECT COUNT(*) AS overdue FROM borrowings
     WHERE status IN ('APPROVED', 'PARTIALLY_RETURNED') AND due_date < CURDATE() ${scope}`,
    params,
  );
  const data = { borrowings: byStatus(borrowings), overdue };

  if (mine) {
    const [{ unread }] = await rows(
      'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = FALSE',
      [actor.id],
    );
    return { ...data, unread_notifications: unread };
  }
  const [stock] = await rows(
    `SELECT COUNT(*) AS item_types,
       CAST(COALESCE(SUM(total_stock), 0) AS UNSIGNED) AS total,
       CAST(COALESCE(SUM(available_stock), 0) AS UNSIGNED) AS available,
       CAST(COALESCE(SUM(borrowed_stock), 0) AS UNSIGNED) AS borrowed,
       CAST(COALESCE(SUM(damaged_stock), 0) AS UNSIGNED) AS damaged,
       CAST(COALESCE(SUM(lost_stock), 0) AS UNSIGNED) AS lost,
       CAST(COALESCE(SUM(available_stock <= minimum_stock), 0) AS UNSIGNED) AS low_stock
     FROM items WHERE status = 'ACTIVE'`,
  );
  data.stock = stock;
  if (actor.role === 'ADMIN') {
    const [{ pending }] = await rows("SELECT COUNT(*) AS pending FROM users WHERE status = 'PENDING'");
    data.pending_users = pending;
  }
  const [{ today }] = await rows('SELECT COUNT(*) AS today FROM returns WHERE DATE(returned_at) = CURDATE()');
  data.returns_today = today;
  return data;
}

export async function charts(actor) {
  const mine = actor.role === 'PEMINJAM';
  const monthly = await rows(
    `SELECT DATE_FORMAT(borrow_date, '%Y-%m') AS month, COUNT(*) AS total FROM borrowings
     WHERE borrow_date >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
       AND status NOT IN ('REJECTED', 'CANCELLED') ${mine ? 'AND user_id = ?' : ''}
     GROUP BY month ORDER BY month`,
    mine ? [actor.id] : [],
  );
  if (mine) return { monthly_borrowings: monthly };
  const monthlyReturns = await rows(
    `SELECT DATE_FORMAT(returned_at, '%Y-%m') AS month, COUNT(*) AS total FROM returns
     WHERE returned_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH) GROUP BY month ORDER BY month`,
  );
  const categories = await rows(
    `SELECT c.name, CAST(SUM(i.total_stock) AS UNSIGNED) AS total FROM items i JOIN categories c ON c.id = i.category_id
     WHERE i.status = 'ACTIVE' GROUP BY c.id, c.name HAVING total > 0 ORDER BY total DESC, c.name LIMIT 8`,
  );
  const topItems = await rows(
    `SELECT i.name, CAST(SUM(d.quantity) AS UNSIGNED) AS total
     FROM borrowing_details d JOIN borrowings b ON b.id = d.borrowing_id JOIN items i ON i.id = d.item_id
     WHERE b.status NOT IN ('PENDING', 'REJECTED', 'CANCELLED')
     GROUP BY i.id, i.name ORDER BY total DESC, i.name LIMIT 5`,
  );
  return { monthly_borrowings: monthly, monthly_returns: monthlyReturns, categories, top_items: topItems };
}
