import { api } from './api.js';
import { h, icon, button, table, form, openForm, openInfo, notify, stockBar, ask, confirmDialog } from './ui.js';
import { listing, nameCell } from './pages.js';

// Satu key per form: klik ulang tidak menggandakan transaksi.
const newKey = () => ({ 'Idempotency-Key': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}` });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const itemChoices = async () =>
  (await api('/items?limit=100&status=ACTIVE')).items.map((i) => [i.id, `${i.name} (tersedia ${i.available_stock})`]);
const done = async (message, reload) => {
  notify(message);
  await reload();
};
const guard = (task) => async () => {
  try {
    await task();
  } catch (err) {
    notify(err.message, 'danger');
  }
};
const reason = { name: 'reason', label: 'Alasan', required: true };
const quantity = { name: 'quantity', label: 'Jumlah', type: 'number', number: true, required: true };

export async function returnForm(id, reload, values = {}) {
  const b = await api(`/borrowings/${id}`);
  const open = b.items.filter((d) => d.quantity > d.returned_quantity);
  const kinds = [['GOOD', 'baik'], ['DAMAGED', 'rusak'], ['LOST', 'hilang']];
  const fields = open.flatMap((d) => kinds.map(([kind, label]) => ({
    name: `${d.id}:${kind}`, type: 'number', number: true,
    label: `${d.name}, ${label} (sisa ${d.quantity - d.returned_quantity})`,
  })));
  const headers = newKey();
  openForm(`Pengembalian ${b.borrowing_code}`, fields, 'Simpan pengembalian', async (data) => {
    const lines = Object.entries(data).filter(([, n]) => n > 0).map(([key, n]) => {
      const [detail, condition] = key.split(':');
      return { borrowing_detail_id: Number(detail), condition, quantity: n };
    });
    if (!lines.length) throw new Error('Isi jumlah minimal pada satu barang.');
    const summary = lines.map((l) => `${open.find((d) => d.id === l.borrowing_detail_id).name} ${l.quantity} (${kinds.find(([k]) => k === l.condition)[1]})`).join(', ');
    // Konfirmasi memakai dialog yang sama; batal berarti isian dibuka kembali.
    if (!(await confirmDialog({ title: 'Simpan pengembalian?', text: summary, label: 'Simpan' }))) {
      setTimeout(() => returnForm(id, reload, data));
      return;
    }
    await api('/returns', 'POST', { borrowing_id: id, items: lines }, headers);
    await reload();
    setTimeout(() => openInfo('Pengembalian Berhasil', h('div', { class: 'success-note' }, h('span', { class: 'stat-icon tone-ok' }, icon('check', 22)), h('p', {}, `Pengembalian ${b.borrowing_code} sudah dicatat dan stok diperbarui.`))));
  }, values);
}

const field = (label, value) => h('div', { class: 'kv' }, h('span', {}, label), h('strong', {}, value ?? '-'));

async function approveForm(b, reload) {
  const [d, items] = await Promise.all([api(`/borrowings/${b.id}`), api('/items?limit=100')]);
  const stockOf = new Map(items.items.map((i) => [i.id, i.available_stock]));
  const short = d.items.some((i) => (stockOf.get(i.item_id) ?? 0) < i.quantity);
  const intro = h('div', {},
    h('p', { class: 'mb-1' }, `Barang: ${d.items.map((i) => `${i.name} x${i.quantity} (tersedia ${stockOf.get(i.item_id) ?? '?'})`).join(', ')}.`),
    short && h('p', { class: 'text-danger mb-1' }, 'Ada barang yang stoknya kurang. Persetujuan akan ditolak sistem.'),
    h('p', { class: 'text-secondary' }, 'Ubah tanggal bila perlu. Peminjam akan menerima pemberitahuan jika tanggal berubah.'));
  openForm(`Setujui ${d.borrowing_code}`, [
    { name: 'borrow_date', label: 'Tanggal mulai', type: 'date', required: true },
    { name: 'due_date', label: 'Tanggal kembali', type: 'date', required: true },
  ], 'Setujui', async (data) => {
    const body = {};
    if (data.borrow_date !== d.borrow_date) body.borrow_date = data.borrow_date;
    if (data.due_date !== d.due_date) body.due_date = data.due_date;
    await api(`/borrowings/${b.id}/approve`, 'PATCH', body);
    await done(Object.keys(body).length ? 'Disetujui. Peminjam diberi tahu tentang perubahan tanggal.' : 'Peminjaman disetujui', reload);
  }, { borrow_date: d.borrow_date, due_date: d.due_date }, intro);
}

export async function borrowingDetail(id, canUpload) {
  const [d, ret] = await Promise.all([api(`/borrowings/${id}`), api(`/returns?borrowing_id=${id}&limit=50`)]);
  const names = new Map(d.items.map((i) => [i.id, i.name]));
  const lines = ret.items.flatMap((r) => r.items);
  const evidence = (x) => h('span', {}, x.evidence_path ? h('a', { href: `/api/return-details/${x.id}/evidence`, target: '_blank', rel: 'noopener' }, 'Lihat') : '-', ' ',
    canUpload && button(x.evidence_path ? 'Ganti' : 'Unggah bukti', () => openForm('Foto bukti pengembalian', [{ name: 'image', label: 'JPG/PNG/WEBP, maks 2 MB', type: 'file', required: true }], 'Unggah', async ({ image }) => {
      const body = new FormData();
      body.append('image', image);
      await api(`/return-details/${x.id}/evidence`, 'POST', body);
      notify('Bukti disimpan');
      setTimeout(() => borrowingDetail(id, canUpload));
    })));
  openInfo(d.borrowing_code, h('div', {},
    field('Tujuan', d.purpose), d.notes && field('Catatan', d.notes),
    field('Tanggal final', `${d.borrow_date} s/d ${d.due_date}`),
    d.requested_borrow_date && field('Tanggal diajukan', `${d.requested_borrow_date} s/d ${d.requested_due_date}`),
    d.rejection_reason && field('Alasan penolakan', d.rejection_reason),
    h('div', { class: 'my-3' }, table(['Barang', 'Dipinjam', 'Kembali'], d.items.map((i) => [i.name, String(i.quantity), String(i.returned_quantity)]))),
    lines.length ? h('div', {}, h('h3', { class: 'h6' }, 'Riwayat pengembalian'),
      table(['Barang', 'Jumlah', 'Kondisi', 'Bukti'], lines.map((x) => [names.get(x.borrowing_detail_id), String(x.quantity), x.condition_status, evidence(x)]))) : null));
}

export function borrowings(view, { user }) {
  const borrower = user.role === 'PEMINJAM';
  const request = () => button('Ajukan peminjaman', () => { location.hash = '#items'; }, 'primary');

  return listing(view, 'Peminjaman', '/borrowings', () => borrower && request(),
    ['Kode', 'Peminjam', 'Pinjam', 'Kembali', 'Status', 'Aksi'],
    (b, reload) => {
      const act = (action, message) => guard(async () => {
        await api(`/borrowings/${b.id}/${action}`, 'PATCH');
        await done(message, reload);
      });
      const pending = b.status === 'PENDING';
      return [b.borrowing_code, b.borrower_name, b.borrow_date, b.due_date, b.status, h('div', {},
        button('Detail', guard(() => borrowingDetail(b.id, !borrower))),
        !borrower && pending && button('Setujui', guard(() => approveForm(b, reload)), 'primary'),
        !borrower && pending && button('Tolak', () => openForm('Tolak peminjaman', [reason], 'Tolak', async (data) => {
          await api(`/borrowings/${b.id}/reject`, 'PATCH', data);
          await done('Peminjaman ditolak', reload);
        }), 'outline-danger'),
        borrower && pending && button('Batalkan', ask({ title: `Batalkan ${b.borrowing_code}?`, text: 'Permintaan ini tidak bisa diaktifkan lagi.', label: 'Batalkan peminjaman', danger: true }, act('cancel', 'Peminjaman dibatalkan'))),
        !borrower && ['APPROVED', 'PARTIALLY_RETURNED'].includes(b.status) &&
          button('Pengembalian', guard(() => returnForm(b.id, reload)), 'primary'))];
    }, false, [{ name: 'status', label: 'Status', options: [['PENDING', 'Menunggu'], ['APPROVED', 'Disetujui'], ['PARTIALLY_RETURNED', 'Kembali sebagian'], ['RETURNED', 'Dikembalikan'], ['COMPLETED', 'Selesai'], ['REJECTED', 'Ditolak'], ['CANCELLED', 'Dibatalkan']] }]);
}

// Form POST stok dengan Idempotency-Key per pembukaan form.
export const post = (heading, url, fields, reload, values) => {
  const headers = newKey();
  openForm(heading, fields, 'Simpan', async (data) => {
    await api(url, 'POST', data, headers);
    await done(url.endsWith('/lost') ? 'Laporan kehilangan dikirim, menunggu persetujuan Admin' : 'Stok diperbarui', reload);
  }, values);
};

export const receiveButton = (reload) => button('Terima barang', guard(async () => post('Penerimaan barang', '/stock-receipts', [
    { name: 'source_type', label: 'Sumber', options: [['PURCHASE', 'Pembelian'], ['DONATION', 'Donasi'], ['GRANT', 'Hibah'], ['OTHER', 'Lainnya']] },
    { name: 'source_name', label: 'Nama sumber (opsional)' },
    { name: 'received_date', label: 'Tanggal terima', type: 'date', required: true },
    { name: 'items', label: 'Barang dan jumlah', type: 'lines', choices: await itemChoices() },
  ], reload, { received_date: today() })), 'primary');


export function stock(view, { user }) {
  return listing(view, 'Stok & Insiden', '/items', () => null,
    ['Barang', 'Stok', 'Aksi'],
    (i, reload) => {
      const url = `/items/${i.id}`;
      return [nameCell(i), stockBar(i), h('div', {},
        button('Rusak', () => post(`Rusak: ${i.name}`, `${url}/damage`, [quantity, reason], reload)),
        button('Perbaiki', () => post(`Perbaiki: ${i.name}`, `${url}/repair`, [quantity, reason], reload)),
        button('Hilang', () => post(`Hilang: ${i.name}`, `${url}/lost`, [
          { name: 'from', label: 'Dari', options: [['AVAILABLE', 'Tersedia'], ['DAMAGED', 'Rusak']] }, quantity, reason], reload)),
        user.role === 'ADMIN' && button('Sesuaikan', () => post(`Sesuaikan: ${i.name}`, '/stock-adjustments', [
          { name: 'item_id', label: 'ID barang', number: true, options: [[i.id, i.name]] },
          { name: 'direction', label: 'Arah', options: [['INCREASE', 'Tambah'], ['DECREASE', 'Kurangi']] },
          { name: 'bucket', label: 'Saldo', options: [['AVAILABLE', 'Tersedia'], ['DAMAGED', 'Rusak'], ['LOST', 'Hilang']] },
          quantity, reason], reload)),
        button('Riwayat', guard(async () => {
          const data = await api(`${url}/stock-history?limit=20`);
          openInfo(`Riwayat ${i.name}`, table(['Jenis', 'Jumlah', 'Oleh', 'Catatan'],
            data.items.map((m) => [m.movement_type, String(m.quantity), m.actor_name, m.notes])));
        })),
        button('Foto', () => openForm(`Foto ${i.name}`, [{ name: 'image', label: 'JPG/PNG/WEBP, maks 2 MB', type: 'file', required: true }],
          'Unggah', async ({ image }) => {
            const body = new FormData();
            body.append('image', image);
            await api(`${url}/image`, 'POST', body);
            await done('Foto disimpan', reload);
          })))];
    });
}

export function reports(view) {
  const result = h('div', { class: 'mt-3' });
  const filter = form([
    { name: 'type', label: 'Jenis laporan', options: [['inventory', 'Inventaris'], ['borrowings', 'Peminjaman'], ['returns', 'Pengembalian'], ['stock-movements', 'Pergerakan stok']] },
    { name: 'from', label: 'Dari tanggal', type: 'date' },
    { name: 'to', label: 'Sampai tanggal', type: 'date' },
  ], 'Tampilkan', async ({ type, ...range }) => {
    const url = `/reports/${type}?${new URLSearchParams(range)}`;
    const data = await api(url);
    result.replaceChildren(
      h('p', {}, ['pdf', 'xlsx'].map((f) => h('a', { class: 'btn btn-sm btn-primary me-2', href: `/api${url}&format=${f}` }, `Unduh ${f.toUpperCase()}`))),
      table(data.columns, data.rows.map((r) => r.map((c) => (c === null ? '-' : String(c))))));
  });
  view.replaceChildren(h('h1', { class: 'h4' }, 'Laporan'), filter, result);
}

export function notifications(view) {
  return listing(view, 'Notifikasi', '/notifications',
    (reload) => button('Tandai semua dibaca', guard(async () => {
      await api('/notifications/read-all', 'PATCH');
      await reload();
    })),
    ['Judul', 'Pesan', 'Status'],
    (n, reload) => [n.title, n.message, n.is_read ? 'Dibaca' : button('Tandai dibaca', guard(async () => {
      await api(`/notifications/${n.id}/read`, 'PATCH');
      await reload();
    }), 'primary')], false);
}
