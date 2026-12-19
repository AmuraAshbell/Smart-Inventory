import { api } from './api.js';
import { h, icon, button, table, form, openInfo, notify, stockBar, pageHeader, emptyState, skeleton, errorState } from './ui.js';
import * as base from './pages.js';
import { listing } from './pages.js';
import { returnForm, receiveButton } from './operations.js';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const SOURCES = { PURCHASE: 'Pembelian', DONATION: 'Donasi', GRANT: 'Hibah', OTHER: 'Lainnya' };

// ---------- Katalog dan pengajuan peminjaman (Peminjam), 4 langkah ----------
const cart = new Map(); // item_id -> { item, qty }
let step = 1;
let details = { borrow_date: today(), due_date: today(), purpose: '' };
let created = null;
const STEPS = ['Pilih barang', 'Detail peminjaman', 'Konfirmasi', 'Selesai'];

export async function items(view, ctx) {
  if (ctx.user.role !== 'PEMINJAM') return base.items(view, ctx);
  if (step === 4) { step = 1; created = null; }
  const [cats, locs, rules] = await Promise.all([api('/categories?limit=100'), api('/locations?limit=100'), api('/settings')]);
  const name = (list, id) => list.items.find((x) => x.id === id)?.name ?? '-';
  const go = (n) => { step = n; show(); };

  const stepper = () => h('ol', { class: 'stepper' }, STEPS.map((label, i) => h('li', { 'aria-current': i + 1 === step && 'step', class: i + 1 < step ? 'done' : '' },
    h('span', {}, i + 1 < step ? icon('check', 14) : String(i + 1)), label)));

  function selectStep() {
    let page = 1; let q = ''; let cat = '';
    const grid = h('div', { class: 'cards' });
    const more = h('div', { class: 'text-center mt-3' });
    const bar = h('div', { class: 'cart-bar' });
    const refresh = () => {
      const next = button('Lanjut', () => go(2), 'primary');
      next.disabled = !cart.size;
      bar.replaceChildren(h('span', {}, cart.size ? `${cart.size} jenis barang dipilih` : 'Belum ada barang dipilih'), next);
    };
    const card = (i) => {
      let qty = cart.get(i.id)?.qty ?? 1;
      const out = i.available_stock < 1;
      const num = h('output', { class: 'qty', 'aria-live': 'polite' }, String(qty));
      const toggle = button('', () => {
        if (cart.has(i.id)) cart.delete(i.id); else cart.set(i.id, { item: i, qty });
        sync();
      });
      const set = (n) => { qty = Math.min(i.available_stock, Math.max(1, n)); if (cart.has(i.id)) cart.get(i.id).qty = qty; sync(); };
      const sync = () => {
        num.textContent = String(qty);
        const chosen = cart.has(i.id);
        toggle.textContent = chosen ? 'Hapus dari daftar' : 'Tambah ke daftar';
        toggle.className = `btn btn-sm ${chosen ? 'btn-outline-danger' : 'btn-primary'} flex-fill`;
        refresh();
      };
      const el = h('article', { class: 'item-card' },
        i.image_path ? h('img', { src: `/api/items/${i.id}/image`, alt: '' }) : h('div', { class: 'ph' }),
        h('strong', {}, i.name), h('span', { class: 'tag' }, i.item_code),
        h('div', { class: 'sline' }, `${name(cats, i.category_id)}, ${i.location_id ? name(locs, i.location_id) : 'lokasi belum diatur'}`),
        stockBar(i),
        out ? h('span', { class: 'pill bad' }, 'Stok habis') : h('div', { class: 'd-flex gap-2 align-items-center' },
          button('−', () => set(qty - 1)), num, button('+', () => set(qty + 1)), toggle));
      el.querySelectorAll('.d-flex > button')[0]?.setAttribute('aria-label', 'Kurangi jumlah');
      el.querySelectorAll('.d-flex > button')[1]?.setAttribute('aria-label', 'Tambah jumlah');
      if (!out) sync();
      return el;
    };
    const load = async (append = false) => {
      if (!append) grid.replaceChildren(skeleton(2));
      try {
        const query = new URLSearchParams({ status: 'ACTIVE', limit: 12, page });
        if (q) query.set('q', q);
        if (cat) query.set('category_id', cat);
        const d = await api(`/items?${query}`);
        if (!append) grid.replaceChildren();
        if (!d.items.length && !append) grid.replaceChildren(emptyState('Barang tidak ditemukan', 'Coba kata kunci atau kategori lain.'));
        grid.append(...d.items.map(card));
        more.replaceChildren(page * d.limit < d.total ? button('Muat lebih banyak', () => { page += 1; load(true); }) : '');
      } catch (err) {
        grid.replaceChildren(errorState(err.message, () => load()));
      }
    };
    const toolbar = h('div', { class: 'toolbar' },
      h('input', { class: 'form-control', type: 'search', placeholder: 'Cari nama atau kode barang, lalu Enter', 'aria-label': 'Cari barang', onchange(e) { q = e.target.value.trim(); page = 1; load(); } }),
      h('label', { class: 'filter' }, h('span', {}, 'Kategori'), h('select', { class: 'form-select', onchange(e) { cat = e.target.value; page = 1; load(); } },
        [['', 'Semua'], ...cats.items.filter((c) => c.status === 'ACTIVE').map((c) => [c.id, c.name])].map(([v, l]) => h('option', { value: v }, l)))));
    refresh();
    load();
    return h('div', {}, toolbar, grid, more, bar);
  }

  const summary = (editable) => table(['Barang', 'Jumlah', 'Lokasi pengambilan', ...(editable ? ['Aksi'] : [])],
    [...cart.values()].map(({ item, qty }) => [item.name, String(qty), item.location_id ? name(locs, item.location_id) : '-',
      ...(editable ? [button('Hapus', () => { cart.delete(item.id); if (!cart.size) go(1); else show(); })] : [])]));

  function detailStep() {
    const f = form([
      { name: 'borrow_date', label: 'Tanggal mulai', type: 'date', required: true },
      { name: 'due_date', label: 'Tanggal pengembalian yang diusulkan', type: 'date', required: true },
      { name: 'purpose', label: 'Tujuan peminjaman', required: true },
      { name: 'notes', label: 'Catatan (opsional)' },
    ], 'Lanjut ke konfirmasi', async (data) => {
      const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
      if (days(today(), data.borrow_date) < rules.min_advance_days) throw new Error(`Ajukan minimal ${rules.min_advance_days} hari sebelum tanggal mulai.`);
      if (days(data.borrow_date, data.due_date) > rules.max_borrow_days) throw new Error(`Durasi peminjaman maksimal ${rules.max_borrow_days} hari.`);
      if (data.borrow_date < today()) throw new Error('Tanggal mulai tidak boleh sebelum hari ini.');
      if (data.due_date < data.borrow_date) throw new Error('Tanggal pengembalian tidak boleh sebelum tanggal mulai.');
      details = data;
      go(3);
    }, details);
    f.append(button('Kembali', () => go(1)));
    return h('div', { class: 'grid-2' }, h('section', { class: 'panel' }, h('h2', {}, 'Detail peminjaman'),
      h('p', { class: 'text-secondary' }, `Durasi maksimal ${rules.max_borrow_days} hari. Ajukan minimal ${rules.min_advance_days} hari sebelum tanggal mulai.`), f), h('section', { class: 'panel' }, h('h2', {}, 'Barang terpilih'), summary(true)));
  }

  function confirmStep() {
    const error = h('div', { class: 'text-danger my-2', role: 'alert' });
    const submit = button('Ajukan Peminjaman', async () => {
      submit.disabled = true; error.textContent = '';
      try {
        created = await api('/borrowings', 'POST', { ...details, items: [...cart.values()].map(({ item, qty }) => ({ item_id: item.id, quantity: qty })) });
        cart.clear();
        go(4);
      } catch (err) {
        error.textContent = err.message;
        submit.disabled = false;
      }
    }, 'primary');
    return h('section', { class: 'panel' }, h('h2', {}, 'Periksa kembali pengajuan Anda'), summary(false),
      h('div', { class: 'kv' }, h('span', {}, 'Tanggal mulai'), h('strong', {}, details.borrow_date)),
      h('div', { class: 'kv' }, h('span', {}, 'Tanggal pengembalian'), h('strong', {}, details.due_date)),
      h('div', { class: 'kv' }, h('span', {}, 'Tujuan'), h('strong', {}, details.purpose)),
      details.notes && h('div', { class: 'kv' }, h('span', {}, 'Catatan'), h('strong', {}, details.notes)), error,
      h('div', { class: 'd-flex gap-2 mt-3' }, button('Kembali', () => go(2)), submit));
  }

  const doneStep = () => h('section', { class: 'panel success-note' }, h('span', { class: 'stat-icon tone-ok' }, icon('check', 24)),
    h('h2', {}, 'Pengajuan Peminjaman Berhasil'),
    h('p', {}, 'Permintaan Anda menunggu persetujuan Admin atau Petugas. Anda akan mendapat notifikasi.'),
    h('div', { class: 'kv' }, h('span', {}, 'Kode transaksi'), h('strong', {}, created.borrowing_code)),
    h('div', { class: 'kv' }, h('span', {}, 'Status'), h('span', { class: 'pill wait' }, 'Menunggu')),
    table(['Barang', 'Jumlah'], created.items.map((i) => [i.name, String(i.quantity)])),
    h('div', { class: 'd-flex gap-2 mt-3 justify-content-center' }, button('Pinjam barang lain', () => go(1)), h('a', { class: 'btn btn-primary', href: '#borrowings' }, 'Lihat peminjaman saya')));

  function show() {
    view.replaceChildren(pageHeader('Katalog Barang', 'Pilih barang, isi detail, lalu ajukan peminjaman.'), stepper(),
      [selectStep, detailStep, confirmStep, doneStep][step - 1]());
  }
  show();
}

// ---------- Pengembalian Barang (Admin/Petugas) ----------
export function returns(view) {
  const late = (b) => (b.due_date < today() ? h('span', {}, `${b.due_date} `, h('span', { class: 'pill bad' }, 'Terlambat')) : b.due_date);
  return listing(view, 'Pengembalian Barang', '/borrowings', () => null,
    ['Kode', 'Peminjam', 'Jatuh tempo', 'Status', 'Aksi'],
    (b, reload) => [b.borrowing_code, b.borrower_name, late(b), b.status,
      button('Proses pengembalian', () => returnForm(b.id, reload).catch((e) => notify(e.message, 'danger')), 'primary')],
    false, [{ name: 'status', label: 'Tampilkan', required: true, options: [['APPROVED', 'Siap dikembalikan'], ['PARTIALLY_RETURNED', 'Kembali sebagian']] }]);
}

// ---------- Stok Masuk ----------
export async function receipts(view) {
  const names = new Map((await api('/items?limit=100').catch(() => ({ items: [] }))).items.map((i) => [i.id, i.name]));
  return listing(view, 'Stok Masuk', '/stock-receipts', (reload) => receiveButton(reload),
    ['Kode', 'Tanggal terima', 'Sumber', 'Petugas', 'Jenis barang', 'Aksi'],
    (r) => [r.receipt_code, r.received_date, `${SOURCES[r.source_type] ?? r.source_type}${r.source_name ? `, ${r.source_name}` : ''}`, r.received_by_name, String(r.items.length),
      button('Detail', () => openInfo(r.receipt_code, table(['Barang', 'Jumlah', 'Catatan'], r.items.map((i) => [names.get(i.item_id) ?? `Barang #${i.item_id}`, String(i.quantity), i.notes]))))],
    false);
}
