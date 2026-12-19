import { api } from './api.js';
import { h, icon, button, table, form, openForm, notify, stockBar, pageHeader, statCard, emptyState, ask } from './ui.js';
import { listing } from './pages.js';

const WIB = { timeZone: 'Asia/Jakarta' };
const today = () => {
  const now = new Date();
  return `${now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...WIB })}, `
    + `${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', ...WIB })} WIB`;
};
const when = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...WIB });
const sum = (b, ...keys) => keys.reduce((n, k) => n + (b[k] ?? 0), 0);
const panel = (title, ...content) => h('section', { class: 'panel' }, h('h2', {}, title), content);

const actions = {
  LOGIN: 'masuk ke sistem', LOGOUT: 'keluar', REQUEST_BORROWING: 'mengajukan peminjaman', APPROVE_BORROWING: 'menyetujui peminjaman',
  REJECT_BORROWING: 'menolak peminjaman', CANCEL_BORROWING: 'membatalkan peminjaman', CREATE_RETURN: 'mencatat pengembalian',
  CREATE_RECEIPT: 'mencatat stok masuk', ADJUST_STOCK: 'menyesuaikan stok', DAMAGE: 'mencatat barang rusak', LOST: 'mencatat barang hilang',
  REPAIR: 'mencatat perbaikan', REPORT_LOSS: 'melaporkan kehilangan barang', APPROVE_LOSS: 'menyetujui laporan kehilangan',
  REJECT_LOSS: 'menolak laporan kehilangan', UPDATE_SETTINGS: 'mengubah pengaturan sistem', UPLOAD_EVIDENCE: 'mengunggah bukti pengembalian',
  CHANGE_BORROWING_DATES: 'mengubah tanggal peminjaman', CHANGE_PASSWORD: 'mengganti password', RESET_PASSWORD: 'mereset password lewat OTP', REGISTER: 'mendaftar akun', APPROVE_USER: 'menyetujui akun', REJECT_USER: 'menolak akun',
  CREATE_STAFF: 'membuat akun staf', UPLOAD_IMAGE: 'mengunggah foto barang', CREATE: 'menambah data', UPDATE: 'mengubah data', ARCHIVE: 'mengarsipkan data',
};
const actionText = (a) => actions[a] ?? a.toLowerCase().replaceAll('_', ' ');

const legend = (s) => h('div', { class: 'legend' }, [['s-av', 'Tersedia', s.available], ['s-bo', 'Dipinjam', s.borrowed], ['s-da', 'Rusak', s.damaged], ['s-lo', 'Hilang', s.lost]]
  .map(([cls, label, n]) => h('span', {}, h('i', { class: cls }), `${label} ${n}`)));

const stockPanel = (s) => panel('Ringkasan kondisi stok', h('p', { class: 'mb-2' }, `${s.total} unit dari ${s.item_types} jenis barang`),
  stockBar({ total_stock: s.total, available_stock: s.available, borrowed_stock: s.borrowed, damaged_stock: s.damaged, lost_stock: s.lost }, true), legend(s));

function chartPanel(data, returned = null) {
  const canvas = h('canvas', { height: 130, role: 'img', 'aria-label': 'Grafik peminjaman dan pengembalian per bulan' });
  const months = [...new Set([...data, ...(returned ?? [])].map((m) => m.month))].sort();
  const series = (rows) => months.map((m) => rows.find((r) => r.month === m)?.total ?? 0);
  const datasets = [{ label: 'Peminjaman', data: series(data), backgroundColor: '#4F46E5', borderRadius: 6, maxBarThickness: 28 }];
  if (returned) datasets.push({ label: 'Pengembalian', data: series(returned), backgroundColor: '#16A34A', borderRadius: 6, maxBarThickness: 28 });
  queueMicrotask(() => new window.Chart(canvas, {
    type: 'bar',
    data: { labels: months, datasets },
    options: { plugins: { legend: { display: Boolean(returned) } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
  }));
  return panel(returned ? 'Peminjaman dan pengembalian 6 bulan terakhir' : 'Aktivitas peminjaman 6 bulan terakhir', months.length ? canvas : emptyState('Belum ada peminjaman', 'Grafik muncul setelah ada transaksi.'));
}

function categoryPanel(rows) {
  const canvas = h('canvas', { role: 'img', 'aria-label': 'Grafik stok per kategori' });
  queueMicrotask(() => new window.Chart(canvas, {
    type: 'bar',
    data: { labels: rows.map((r) => r.name), datasets: [{ label: 'Unit', data: rows.map((r) => r.total), backgroundColor: '#4F46E5', borderRadius: 6, maxBarThickness: 24 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } },
  }));
  return panel('Stok per kategori', rows.length ? h('div', { style: `height:${rows.length * 40 + 56}px` }, canvas) : emptyState('Belum ada stok', 'Grafik muncul setelah ada stok masuk.'));
}

const stockStats = (s, b) => [
  statCard('cube', 'Total Barang', s.total, 'tone-primary', `${s.item_types} jenis`),
  statCard('check', 'Barang Tersedia', s.available, 'tone-ok'),
  statCard('clipboard', 'Barang Dipinjam', s.borrowed, 'tone-info'),
  statCard('alert', 'Barang Rusak', s.damaged, 'tone-warn'),
  statCard('alert', 'Barang Hilang', s.lost, 'tone-bad'),
  statCard('history', 'Peminjaman Aktif', sum(b, 'APPROVED', 'PARTIALLY_RETURNED'), 'tone-primary'),
];

const pending = (rows) => {
  const list = rows.filter(([n]) => n > 0);
  return panel('Perlu tindakan', list.length
    ? h('ul', { class: 'work' }, list.map(([n, text, href]) => h('li', {}, h('b', {}, String(n)), h('span', {}, text), h('a', { class: 'btn btn-sm btn-outline-secondary', href }, 'Tinjau'))))
    : emptyState('Semua beres', 'Tidak ada yang perlu ditindak.'));
};

const borrowingTable = (items, empty) => table(['Kode', 'Peminjam', 'Jatuh tempo', 'Status'],
  items.map((b) => [b.borrowing_code, b.borrower_name, b.due_date, b.status]), empty);

async function admin(view, user) {
  const [s, c, log, pendingLoss] = await Promise.all([api('/dashboard/summary'), api('/dashboard/charts'), api('/activity-logs?limit=8'), api('/loss-reports?status=PENDING_APPROVAL&limit=1')]);
  view.replaceChildren(
    pageHeader('Dashboard', 'Pantau dan kelola seluruh aktivitas inventaris sekolah.'),
    h('p', { class: 'greeting' }, `Halo, ${user.name}. ${today()}`),
    h('div', { class: 'stats six' }, stockStats(s.stock, s.borrowings)),
    h('div', { class: 'grid-2' }, chartPanel(c.monthly_borrowings, c.monthly_returns), stockPanel(s.stock)),
    h('div', { class: 'grid-2' },
      pending([[s.pending_users, 'registrasi menunggu persetujuan', '#users'], [pendingLoss.total, 'laporan kehilangan menunggu persetujuan', '#losses'],
        [s.borrowings.PENDING ?? 0, 'peminjaman menunggu persetujuan', '#borrowings'], [s.overdue, 'peminjaman melewati batas kembali', '#borrowings']]),
      panel('Aktivitas terbaru', log.items.length
        ? h('ul', { class: 'feed' }, log.items.map((l) => h('li', {}, h('span', {}, h('strong', {}, l.actor_name ?? 'Sistem'), ` ${actionText(l.action)}`), h('time', {}, when(l.created_at)))))
        : emptyState('Belum ada aktivitas'))),
    h('div', { class: 'grid-2', style: 'grid-template-columns: 1fr' }, categoryPanel(c.categories)));
}

async function petugas(view) {
  const [s, c, wait, active, items] = await Promise.all([api('/dashboard/summary'), api('/dashboard/charts'),
    api('/borrowings?status=PENDING&limit=5'), api('/borrowings?status=APPROVED&limit=5'), api('/items?limit=100&status=ACTIVE')]);
  const low = items.items.filter((i) => i.available_stock <= i.minimum_stock);
  const bad = items.items.filter((i) => i.damaged_stock > 0 || i.lost_stock > 0);
  const stats = stockStats(s.stock, s.borrowings);
  stats.splice(4, 2, statCard('clipboard', 'Menunggu Persetujuan', s.borrowings.PENDING ?? 0, 'tone-bad'), statCard('history', 'Pengembalian Hari Ini', s.returns_today, 'tone-primary'));
  view.replaceChildren(
    pageHeader('Dashboard Petugas', 'Kelola operasional inventaris dan transaksi peminjaman.'),
    h('p', { class: 'greeting' }, today()),
    h('div', { class: 'stats six' }, stats),
    h('div', { class: 'grid-2' },
      panel('Permintaan peminjaman terbaru', borrowingTable(wait.items, 'Tidak ada permintaan baru.'), h('a', { class: 'more', href: '#borrowings' }, 'Buka data peminjaman')),
      panel('Pengembalian yang perlu diproses', borrowingTable(active.items, 'Tidak ada peminjaman berjalan.'), h('a', { class: 'more', href: '#borrowings' }, 'Buka data peminjaman'))),
    h('div', { class: 'grid-2' },
      panel('Peringatan stok minimum', low.length ? h('ul', { class: 'feed' }, low.slice(0, 6).map((i) => h('li', {}, h('span', {}, i.name), h('b', {}, `${i.available_stock} tersedia`)))) : emptyState('Stok aman')),
      panel('Barang rusak atau hilang', bad.length ? h('ul', { class: 'feed' }, bad.slice(0, 6).map((i) => h('li', {}, h('span', {}, i.name), h('b', {}, `rusak ${i.damaged_stock}, hilang ${i.lost_stock}`)))) : emptyState('Tidak ada insiden'))),
    h('div', { class: 'grid-2' }, chartPanel(c.monthly_borrowings, c.monthly_returns), stockPanel(s.stock)),
    h('div', { class: 'grid-2' }, categoryPanel(c.categories)));
}

async function peminjam(view) {
  const [s, c, mine, notes] = await Promise.all([api('/dashboard/summary'), api('/dashboard/charts'), api('/borrowings?limit=5'), api('/notifications?limit=4')]);
  const b = s.borrowings;
  view.replaceChildren(
    pageHeader('Dashboard Peminjam', 'Temukan barang dan pantau peminjaman Anda.', h('a', { class: 'btn btn-primary', href: '#items' }, 'Jelajahi Katalog Barang')),
    h('p', { class: 'greeting' }, today()),
    h('div', { class: 'stats' }, [
      statCard('clipboard', 'Peminjaman Aktif', sum(b, 'APPROVED', 'PARTIALLY_RETURNED'), 'tone-info'),
      statCard('history', 'Menunggu Persetujuan', b.PENDING ?? 0, 'tone-warn'),
      statCard('check', 'Sudah Dikembalikan', sum(b, 'RETURNED', 'COMPLETED'), 'tone-ok'),
      statCard('alert', 'Terlambat', s.overdue, 'tone-bad'),
    ]),
    h('div', { class: 'grid-2' },
      panel('Peminjaman terbaru', borrowingTable(mine.items, 'Belum ada peminjaman. Buka katalog untuk memulai.'), h('a', { class: 'more', href: '#borrowings' }, 'Lihat semua peminjaman')),
      panel('Notifikasi terbaru', notes.items.length ? h('ul', { class: 'feed' }, notes.items.map((n) => h('li', {}, h('span', {}, h('strong', {}, n.title), ` ${n.message}`), h('time', {}, when(n.created_at))))) : emptyState('Belum ada notifikasi'),
        h('a', { class: 'more', href: '#notifications' }, 'Buka notifikasi'))),
    h('div', { class: 'grid-2' }, chartPanel(c.monthly_borrowings)));
}

export const dashboard = (view, { user }) => ({ ADMIN: admin, PETUGAS: petugas, PEMINJAM: peminjam })[user.role](view, user);

export function profile(view, { user, setUser }) {
  const row = (label, value) => h('div', { class: 'kv' }, h('span', {}, label), h('strong', {}, value ?? '-'));
  const refresh = async () => setUser((await api('/auth/me')).user);
  const photo = user.avatar_path
    ? h('img', { class: 'avatar lg', src: `/api/auth/me/avatar?v=${user.avatar_path}`, alt: `Foto profil ${user.name}` })
    : h('div', { class: 'avatar lg', 'aria-hidden': 'true' }, user.name.slice(0, 1).toUpperCase());
  const upload = () => openForm('Foto profil', [{ name: 'image', label: 'JPG/PNG/WEBP, maks 2 MB', type: 'file', required: true }], 'Unggah', async ({ image }) => {
    const body = new FormData();
    body.append('image', image);
    await api('/auth/me/avatar', 'POST', body);
    await refresh();
    notify('Foto profil disimpan');
  });
  const remove = ask({ title: 'Hapus foto profil?', text: 'Foto diganti inisial nama.', label: 'Hapus', danger: true }, async () => {
    await api('/auth/me/avatar', 'DELETE');
    await refresh();
    notify('Foto profil dihapus');
  });
  view.replaceChildren(pageHeader('Profil Saya', 'Lihat dan perbarui data akun Anda.'),
    h('div', { class: 'grid-2' },
      panel('Data akun', photo, h('div', { class: 'mb-3' }, button('Ubah foto', upload), user.avatar_path && button('Hapus foto', remove, 'outline-danger')),
        row('Nama', user.name), row('Email', user.email), row('Telepon', user.phone),
        row('Role', { ADMIN: 'Admin', PETUGAS: 'Petugas', PEMINJAM: 'Peminjam' }[user.role]), row('Status akun', 'Aktif')),
      panel('Ubah profil', form([{ name: 'name', label: 'Nama', required: true }, { name: 'phone', label: 'Telepon', nullable: true }], 'Simpan perubahan', async (data) => {
        const result = await api('/auth/me', 'PATCH', { name: data.name, phone: data.phone ?? null });
        setUser({ ...user, ...result.user });
        notify('Profil diperbarui');
      }, user), h('p', { class: 'text-secondary mt-3 mb-0' }, 'Email dan role hanya bisa diubah oleh Admin.'))),
    h('div', { class: 'grid-2' }, panel('Ubah password', form([
      { name: 'current_password', label: 'Password saat ini', type: 'password', required: true },
      { name: 'new_password', label: 'Password baru (min. 8 karakter)', type: 'password', required: true },
      { name: 'confirm', label: 'Ulangi password baru', type: 'password', required: true },
    ], 'Ubah password', async (d) => {
      if (d.new_password !== d.confirm) throw new Error('Konfirmasi password tidak sama.');
      await api('/auth/password', 'PATCH', { current_password: d.current_password, new_password: d.new_password });
      notify('Password diperbarui. Sesi di perangkat lain dihentikan.');
      view.querySelectorAll('form')[1]?.reset();
    }))));
}

export const activity = (view) => listing(view, 'Riwayat Aktivitas', '/activity-logs', () => null,
  ['Pengguna', 'Aktivitas', 'Entitas', 'Waktu', 'IP'],
  (l) => [l.actor_name ?? 'Sistem', actionText(l.action), l.entity_type, when(l.created_at), l.ip_address], false);
