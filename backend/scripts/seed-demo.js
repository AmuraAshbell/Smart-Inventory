// Data contoh kecil untuk semua tabel bisnis. Memakai service aplikasi agar stok, riwayat, notifikasi, dan log tetap konsisten.
// Pakai:  npm run db:seed:demo            (database masih kosong)
//         npm run db:seed:demo -- --reset (hapus data lama selain akun Admin, lalu isi ulang)
import bcrypt from 'bcrypt';
import { deflateSync, crc32 } from 'node:zlib';
import { pool } from '../src/config/db.js';
import { transaction } from '../src/utils/index.js';
import { saveImage } from '../src/utils/upload.js';
import * as auth from '../src/services/auth.service.js';
import * as users from '../src/services/user.service.js';
import * as master from '../src/services/master.service.js';
import * as itemService from '../src/services/item.service.js';
import * as stock from '../src/services/stock.service.js';
import * as borrowing from '../src/services/borrowing.service.js';
import * as returns from '../src/services/return.service.js';
import * as condition from '../src/services/condition.service.js';
import * as loss from '../src/services/loss.service.js';
import { runReminders } from '../src/jobs/reminders.js';

const PASSWORD = 'Password123';
const IP = '127.0.0.1';
const q = async (sql, params = []) => (await pool.query(sql, params))[0];
const today = async (offset = 0) => (await q("SELECT DATE_FORMAT(CURDATE() + INTERVAL ? DAY, '%Y-%m-%d') AS d", [offset]))[0].d;

// PNG polos berukuran kecil sebagai foto contoh.
function png(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const size = 96;
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    rows[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const inner = x > 24 && x < 72 && y > 28 && y < 68;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      [rows[o], rows[o + 1], rows[o + 2]] = inner ? [255, 255, 255] : [r, g, b];
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

async function guard() {
  const [{ n }] = await q('SELECT (SELECT COUNT(*) FROM items) + (SELECT COUNT(*) FROM categories) AS n');
  if (process.argv.includes('--reset')) {
    console.log('Menghapus data lama (akun Admin dan pengaturan dipertahankan)...');
    await q('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of ['activity_logs', 'borrowing_details', 'borrowings', 'categories', 'idempotency_keys', 'items', 'locations', 'login_history',
      'loss_reports', 'notifications', 'password_resets', 'return_details', 'returns', 'stock_movements', 'stock_receipt_details', 'stock_receipts']) {
      await q(`TRUNCATE TABLE ${t}`);
    }
    await q("DELETE FROM users WHERE role <> 'ADMIN'");
    await q('SET FOREIGN_KEY_CHECKS = 1');
  } else if (n > 0) {
    throw new Error('Database sudah berisi barang atau kategori. Jalankan dengan "-- --reset" jika ingin mengganti dengan data contoh.');
  }
}

try {
  const [admin] = await q("SELECT id, name, role FROM users WHERE role = 'ADMIN' ORDER BY id LIMIT 1");
  if (!admin) throw new Error('Belum ada akun Admin. Jalankan "npm run db:seed" dulu.');
  await guard();

  // ----- Pengguna -----
  const staffInput = [['Rudi Hartono', 'rudi@demo.sekolah.id', '081234560001'], ['Sari Wulandari', 'sari@demo.sekolah.id', '081234560002']];
  const staff = [];
  for (const [name, email, phone] of staffInput) {
    const { id } = await users.createStaff({ name, email, password: PASSWORD, phone, role: 'PETUGAS' }, admin, IP);
    staff.push({ id, name, role: 'PETUGAS' });
  }
  const borrowers = {};
  const people = [['Budi Santoso', 'budi', 'ACTIVE'], ['Dewi Lestari', 'dewi', 'ACTIVE'], ['Andi Pratama', 'andi', 'ACTIVE'],
    ['Rina Marlina', 'rina', 'INACTIVE'], ['Maya Putri', 'maya', 'PENDING'], ['Joko Susilo', 'joko', 'REJECTED']];
  for (const [name, key, status] of people) {
    const { id } = await auth.register({ name, email: `${key}@demo.sekolah.id`, password: PASSWORD, phone: `0812345601${Object.keys(borrowers).length}0` }, IP);
    borrowers[key] = { id, name, role: 'PEMINJAM' };
    if (status === 'ACTIVE' || status === 'INACTIVE') await users.decideRegistration(id, null, admin, IP);
    if (status === 'INACTIVE') await users.setStatus(id, 'INACTIVE', admin, IP);
    if (status === 'REJECTED') await users.decideRegistration(id, 'Data pendaftaran tidak lengkap', admin, IP);
  }
  const [rudi, sari] = staff;
  const { budi, dewi, andi } = borrowers;

  // ----- Kategori, lokasi, barang -----
  const cat = {};
  for (const [key, name, description] of [['elk', 'Elektronik', 'Perangkat elektronik dan aksesori'], ['lab', 'Alat Lab', 'Peralatan praktikum'],
    ['ors', 'Olahraga', 'Perlengkapan olahraga'], ['atk', 'Alat Tulis & Kantor', 'Perlengkapan kelas dan kantor'], ['old', 'Perabot Lama', 'Tidak dipakai lagi']]) {
    cat[key] = (await master.create('categories', { name, description }, admin, IP)).id;
  }
  await master.update('categories', cat.old, { status: 'ARCHIVED' }, admin, IP);
  const loc = {};
  for (const [key, name, room_code] of [['kom', 'Lab Komputer', 'R-101'], ['ipa', 'Lab IPA', 'R-201'], ['gud', 'Gudang Utama', 'G-01'], ['ora', 'Ruang Olahraga', 'R-OR']]) {
    loc[key] = (await master.create('locations', { name, room_code, description: `Ruang ${name}` }, rudi, IP)).id;
  }
  const catalog = [
    ['ELK-001', 'Proyektor Epson EB-X06', 'elk', 'kom', 1, '4F46E5'], ['ELK-002', 'Laptop Asus Vivobook', 'elk', 'kom', 3, '2563EB'],
    ['ELK-003', 'Kamera DSLR Canon 800D', 'elk', 'gud', 1, '0F766E'], ['ELK-004', 'Speaker Portable JBL', 'elk', 'gud', 1, '7C3AED'],
    ['ELK-005', 'Kabel HDMI 5 meter', 'elk', 'kom', 3, '475569'], ['LAB-001', 'Mikroskop Binokuler', 'lab', 'ipa', 2, '16A34A'],
    ['LAB-002', 'Gelas Ukur 250 ml', 'lab', 'ipa', 5, '0EA5E9'], ['LAB-003', 'Multimeter Digital', 'lab', 'ipa', 2, 'CA8A04'],
    ['ORS-001', 'Bola Basket Molten', 'ors', 'ora', 3, 'EA580C'], ['ATK-001', 'Papan Tulis Portabel', 'atk', 'gud', 1, 'B9863F'],
  ];
  const item = {};
  for (const [code, name, c, l, minimum, color] of catalog) {
    const created = await itemService.create({ item_code: code, name, category_id: cat[c], location_id: loc[l], minimum_stock: minimum, description: `${name} milik sekolah` }, rudi, IP);
    item[code] = created.id;
    const file = await saveImage({ buffer: png(color) });
    await q('UPDATE items SET image_path = ? WHERE id = ?', [file, created.id]);
  }
  const I = (code) => item[code];

  // ----- Stok masuk (3 penerimaan) dan penyesuaian -----
  const receive = (input, actor) => transaction((db) => stock.receive(db, input, actor, IP));
  await receive({ source_type: 'PURCHASE', source_name: 'CV Sinar Teknologi', received_date: await today(-45), notes: 'Pengadaan semester ganjil',
    items: [['ELK-001', 6], ['ELK-002', 20], ['ELK-003', 3], ['ELK-004', 5], ['ELK-005', 15]].map(([c, quantity]) => ({ item_id: I(c), quantity })) }, rudi);
  await receive({ source_type: 'GRANT', source_name: 'Dinas Pendidikan', received_date: await today(-30),
    items: [['LAB-001', 8], ['LAB-002', 30], ['LAB-003', 10]].map(([c, quantity]) => ({ item_id: I(c), quantity })) }, sari);
  await receive({ source_type: 'DONATION', source_name: 'Komite Sekolah', received_date: await today(-10), notes: 'Sumbangan alumni',
    items: [['ORS-001', 12], ['ATK-001', 4]].map(([c, quantity]) => ({ item_id: I(c), quantity })) }, rudi);
  await transaction((db) => stock.adjust(db, { item_id: I('LAB-002'), direction: 'INCREASE', bucket: 'AVAILABLE', quantity: 2, reason: 'Koreksi stock opname' }, admin, IP));

  // ----- Peminjaman -----
  const make = async (user, items, start, due, purpose, notes) => borrowing.create({
    borrow_date: await today(start), due_date: await today(due), purpose, ...(notes && { notes }),
    items: items.map(([c, quantity]) => ({ item_id: I(c), quantity })),
  }, user, IP);
  // Geser tanggal ke masa lalu (riwayat) setelah data dibuat lewat aturan normal.
  const shift = async (id, startOffset, dueOffset) => {
    await q('UPDATE borrowings SET borrow_date = CURDATE() + INTERVAL ? DAY, due_date = CURDATE() + INTERVAL ? DAY, created_at = CURDATE() + INTERVAL ? DAY, approved_at = CURDATE() + INTERVAL ? DAY WHERE id = ?',
      [startOffset, dueOffset, startOffset - 1, startOffset, id]);
    await q("UPDATE stock_movements SET created_at = CURDATE() + INTERVAL ? DAY WHERE reference_type = 'borrowing' AND reference_id = ?", [startOffset, id]);
  };
  const giveBack = async (b, lines, actor, daysAgo) => {
    const r = await transaction((db) => returns.create(db, { borrowing_id: b.id, items: lines.map(([detail, quantity, cond]) => ({ borrowing_detail_id: b.items[detail].id, quantity, condition: cond })) }, actor, IP));
    await q('UPDATE returns SET returned_at = CURDATE() + INTERVAL ? DAY WHERE id = ?', [-daysAgo, r.id]);
    await q("UPDATE stock_movements SET created_at = CURDATE() + INTERVAL ? DAY WHERE reference_type = 'return' AND reference_id = ?", [-daysAgo, r.id]);
  };

  await make(budi, [['ELK-001', 1], ['ELK-005', 1]], 0, 2, 'Presentasi kelas XI', 'Ambil setelah jam istirahat');            // menunggu
  await make(dewi, [['ELK-002', 5]], 1, 4, 'Ujian praktik TIK');                                                                 // menunggu
  const b3 = await make(andi, [['ELK-003', 1], ['ELK-004', 1]], 0, 3, 'Dokumentasi acara sekolah');
  await borrowing.approve(b3.id, {}, rudi, IP);                                                                                   // berjalan
  const b4 = await make(budi, [['LAB-001', 3]], 0, 1, 'Praktikum biologi');
  await borrowing.approve(b4.id, {}, sari, IP);
  await shift(b4.id, -9, -2);                                                                                                     // terlambat
  const b5 = await make(dewi, [['ELK-002', 10]], 0, 2, 'Try out komputer');
  await borrowing.approve(b5.id, {}, rudi, IP);
  await giveBack(b5, [[0, 6, 'GOOD'], [0, 1, 'DAMAGED']], sari, 1);                                                               // kembali sebagian
  await shift(b5.id, -5, 1);
  const b6 = await make(andi, [['ORS-001', 6]], 0, 3, 'Turnamen antar kelas');
  await borrowing.approve(b6.id, {}, rudi, IP);
  await giveBack(b6, [[0, 6, 'GOOD']], rudi, 36);                                                                                 // dikembalikan
  await shift(b6.id, -40, -37);
  const b7 = await make(budi, [['LAB-002', 10]], 0, 2, 'Praktikum kimia');
  await borrowing.approve(b7.id, {}, sari, IP);
  await giveBack(b7, [[0, 8, 'GOOD'], [0, 1, 'DAMAGED'], [0, 1, 'LOST']], rudi, 18);                                              // selesai (ada hilang)
  await shift(b7.id, -20, -17);
  const b8 = await make(dewi, [['LAB-003', 2]], 0, 2, 'Praktikum fisika');
  await borrowing.reject(b8.id, 'Sedang dipakai ujian praktik', rudi, IP);
  const b9 = await make(andi, [['ATK-001', 1]], 2, 3, 'Rapat OSIS');
  await borrowing.cancel(b9.id, andi, IP);

  // ----- Rusak, perbaikan, laporan kehilangan -----
  const note = (_, kind, code, quantity, reason, actor, from) => transaction((tx) => condition.record(tx, kind, I(code), { quantity, reason, ...(from && { from }) }, actor, IP));
  await note(null, 'damage', 'ELK-001', 1, 'Lensa berdebu dan lampu redup', rudi);
  await note(null, 'repair', 'ELK-001', 1, 'Dibersihkan teknisi', sari);
  await note(null, 'damage', 'ELK-005', 2, 'Konektor patah', rudi);
  await note(null, 'lost', 'ELK-004', 1, 'Tidak ditemukan setelah acara', rudi, 'AVAILABLE');     // menunggu
  const l2 = await note(null, 'lost', 'ELK-005', 1, 'Hilang saat pindah ruangan', sari, 'AVAILABLE');
  await loss.approve(l2.id, admin, IP);                                                                    // disetujui
  const l3 = await note(null, 'lost', 'LAB-003', 1, 'Diduga hilang di lab', rudi, 'AVAILABLE');
  await loss.reject(l3.id, 'Barang ditemukan di lemari lab', admin, IP);                                   // ditolak

  // ----- Notifikasi pengingat, riwayat login, reset password, kunci idempotensi -----
  await runReminders();
  await q('UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE id % 3 = 0');
  const ua = {
    chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
    android: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
    firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
  };
  for (const [uid, email, ok, agent, ago] of [[admin.id, 'admin', true, ua.chrome, 1], [rudi.id, 'rudi@demo.sekolah.id', true, ua.firefox, 2], [budi.id, 'budi@demo.sekolah.id', true, ua.android, 3],
    [dewi.id, 'dewi@demo.sekolah.id', false, ua.chrome, 4], [dewi.id, 'dewi@demo.sekolah.id', true, ua.chrome, 4], [null, 'tidakada@demo.sekolah.id', false, ua.firefox, 5]]) {
    await q('INSERT INTO login_history (user_id, email, success, ip_address, user_agent, created_at) VALUES (?, ?, ?, ?, ?, NOW() - INTERVAL ? HOUR)', [uid, email, ok, `192.168.1.${10 + ago}`, agent, ago]);
  }
  await q("INSERT INTO password_resets (user_id, otp_hash, token_hash, attempts, expires_at, verified_at, used_at, ip_address, created_at) VALUES (?, ?, ?, 0, NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 2 DAY, ?, NOW() - INTERVAL 2 DAY)",
    [andi.id, 'a'.repeat(64), 'b'.repeat(64), IP]);
  for (const [user, endpoint, key, status, body] of [[rudi.id, 'POST /api/stock-receipts', 'demo-receipt-0001', 201, { id: 1 }], [sari.id, 'POST /api/returns', 'demo-return-0001', 201, { id: 1 }]]) {
    await q('INSERT INTO idempotency_keys (user_id, endpoint, idem_key, request_hash, response_status, response_body) VALUES (?, ?, ?, ?, ?, ?)',
      [user, endpoint, key, 'c'.repeat(64), status, JSON.stringify(body)]);
  }

  const counts = await q(`SELECT 'users' t, COUNT(*) n FROM users UNION ALL SELECT 'items', COUNT(*) FROM items UNION ALL SELECT 'borrowings', COUNT(*) FROM borrowings
    UNION ALL SELECT 'returns', COUNT(*) FROM returns UNION ALL SELECT 'stock_movements', COUNT(*) FROM stock_movements UNION ALL SELECT 'notifications', COUNT(*) FROM notifications`);
  console.log('Data contoh dibuat:', counts.map((r) => `${r.t} ${r.n}`).join(', '));
  console.log(`Login contoh: rudi@demo.sekolah.id (Petugas), budi@demo.sekolah.id (Peminjam). Password semua akun contoh: ${PASSWORD}`);
} finally {
  await pool.end();
}
