import { api } from './api.js';
import { openInfo, h, icon, button, table, form, openForm, notify, stockBar, ask, skeleton, errorState, pageHeader } from './ui.js';

const title = (text, ...actions) => pageHeader(text, null, ...actions);

const run = async (task, message, reload) => {
  try {
    await task();
    notify(message);
    await reload();
  } catch (err) {
    notify(err.message, 'danger');
  }
};

const email = { name: 'email', label: 'Email', type: 'email', required: true };
const password = { name: 'password', label: 'Password (min. 8)', type: 'password', required: true };
const name = { name: 'name', label: 'Nama', required: true };
const phone = { name: 'phone', label: 'Telepon', nullable: true };

// Kartu untuk halaman tamu (masuk, daftar, lupa password) di atas foto latar.
export const authCard = (heading, sub, ...content) => h('div', { class: 'auth-page' }, h('div', { class: 'plate' },
  h('div', { class: 'logo-row' }, h('span', { class: 'logo' }, icon('cube', 22)), h('span', { class: 'brand-name' }, 'Smart Inventory')),
  heading && h('h1', { class: 'auth-title' }, heading), sub && h('p', { class: 'auth-sub' }, sub), ...content));

export function login(view, { onLogin }) {
  const f = form([
    { name: 'email', label: 'Email', type: 'email', required: true, icon: 'mail', attrs: { autocomplete: 'username', placeholder: 'nama@sekolah.sch.id' } },
    { name: 'password', label: 'Password', type: 'password', required: true, icon: 'lock', attrs: { autocomplete: 'current-password' } },
    { name: 'remember', label: 'Ingat saya', type: 'checkbox' },
  ], 'Masuk', async (data) => onLogin((await api('/auth/login', 'POST', data)).user));
  const row = f.querySelector('.form-check');
  row.classList.add('remember-row');
  row.append(h('a', { href: '#forgot' }, 'Lupa password?'));
  view.replaceChildren(authCard('Selamat datang kembali', 'Masuk untuk mengelola dan meminjam barang.', f,
    h('p', { class: 'auth-foot' }, 'Belum punya akun? ', h('a', { href: '#register' }, 'Daftar sebagai peminjam'))));
}

export function register(view) {
  view.replaceChildren(authCard('Buat akun peminjam', 'Akun aktif setelah disetujui Admin. Anda akan mendapat notifikasi.',
    form([
      { name: 'name', label: 'Nama lengkap', required: true, icon: 'user', attrs: { autocomplete: 'name' } },
      { name: 'email', label: 'Email', type: 'email', required: true, icon: 'mail', attrs: { autocomplete: 'email' } },
      { name: 'phone', label: 'Telepon (opsional)', nullable: true, icon: 'phone', attrs: { autocomplete: 'tel' } },
      { name: 'password', label: 'Password (min. 8 karakter)', type: 'password', required: true, icon: 'lock', attrs: { autocomplete: 'new-password' } },
    ], 'Daftar', async (data) => {
      await api('/auth/register', 'POST', data);
      location.hash = '#login';
      setTimeout(() => notify('Pendaftaran diterima. Tunggu persetujuan Admin.'));
    }),
    h('p', { class: 'auth-foot' }, 'Sudah punya akun? ', h('a', { href: '#login' }, 'Masuk'))));
}

// Daftar dengan pencarian dan halaman.
// filters: [{ name, label, options: [[nilai, teks]], required }] menjadi parameter query.
export async function listing(view, heading, url, actions, headers, toRow, search = true, filters = []) {
  let page = 1;
  let q = '';
  const extra = Object.fromEntries(filters.map((f) => [f.name, f.required ? String(f.options[0][0]) : '']));
  const body = h('div');
  const load = async () => {
    body.replaceChildren(skeleton());
    let data;
    try {
      const query = new URLSearchParams({ page, limit: 20 });
      if (q) query.set('q', q);
      for (const [key, value] of Object.entries(extra)) if (value) query.set(key, value);
      data = await api(`${url}?${query}`);
    } catch (err) {
      body.replaceChildren(errorState(err.message, load));
      return;
    }
    const pages = Math.max(1, Math.ceil(data.total / data.limit));
    const prev = button('Sebelumnya', () => { page -= 1; load(); });
    const next = button('Berikutnya', () => { page += 1; load(); });
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
    body.replaceChildren(table(headers, data.items.map((row) => toRow(row, load)), q || Object.values(extra).some(Boolean) ? 'Tidak ada data yang cocok dengan pencarian atau filter.' : 'Belum ada data. Gunakan tombol Tambah untuk memulai.'),
      h('div', { class: 'mt-2' }, prev, next, `Halaman ${page} dari ${pages}`));
  };
  const box = search && h('input', {
    class: 'form-control', type: 'search', placeholder: 'Cari lalu tekan Enter', 'aria-label': 'Cari',
    onchange(e) { q = e.target.value.trim(); page = 1; load(); },
  });
  const selects = filters.map((f) => h('label', { class: 'filter' }, h('span', {}, f.label),
    f.type === 'date' ? h('input', { class: 'form-control', type: 'date', onchange(e) { extra[f.name] = e.target.value; page = 1; load(); } }) : h('select', { class: 'form-select', onchange(e) { extra[f.name] = e.target.value; page = 1; load(); } },
      (f.required ? f.options : [['', 'Semua'], ...f.options]).map(([v, l]) => h('option', { value: v }, l)))));
  view.replaceChildren(title(heading, actions(load)), box || selects.length ? h('div', { class: 'toolbar' }, box, selects) : null, body);
  await load();
}

export function users(view) {
  const staffFields = [name, email, password, phone, { name: 'role', label: 'Role', options: [['PETUGAS', 'Petugas'], ['ADMIN', 'Admin']] }];
  return listing(view, 'Pengguna',  '/users',
    (reload) => button('Tambah petugas/admin', () => openForm('Akun baru', staffFields, 'Simpan', async (d) => {
      await api('/users', 'POST', d); await reload();
    }), 'primary'),
    ['Nama', 'Email', 'Role', 'Status', 'Aksi'],
    (u, reload) => [u.name, u.email, u.role, u.status, h('div', {},
      u.status === 'PENDING' && button('Setujui', ask({ title: `Setujui ${u.name}?`, text: 'Akun akan aktif dan bisa login.', label: 'Setujui' }, () => run(() => api(`/users/${u.id}/approve`, 'PATCH'), 'Akun disetujui', reload)), 'primary'),
      u.status === 'PENDING' && button('Tolak', () => openForm(`Tolak ${u.name}`, [{ name: 'reason', label: 'Alasan', required: true }], 'Tolak', async (d) => {
        await api(`/users/${u.id}/reject`, 'PATCH', d); await reload();
      }), 'outline-danger'),
      ['ACTIVE', 'INACTIVE'].includes(u.status) && button(u.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan', ask(u.status === 'ACTIVE' ? { title: `Nonaktifkan ${u.name}?`, text: 'Pengguna tidak bisa login sampai diaktifkan lagi.', label: 'Nonaktifkan', danger: true } : null, () => run(
        () => api(`/users/${u.id}/status`, 'PATCH', { status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), 'Status diubah', reload))))],
    false);
}

function crud(view, { heading, url, fields, headers, cells, canEdit, extra, filters }) {
  const save = (record, reload) => openForm(record ? `Ubah ${record.name}` : `Tambah ${heading.toLowerCase()}`, fields, 'Simpan', async (data) => {
    await api(record ? `${url}/${record.id}` : url, record ? 'PATCH' : 'POST', data);
    notify('Data disimpan');
    await reload();
  }, record ?? {});
  return listing(view, heading, url,
    (reload) => canEdit && button('Tambah', () => save(null, reload), 'primary'),
    [...headers, 'Status', ...(canEdit ? ['Aksi'] : [])],
    (row, reload) => {
      const archived = row.status === 'ARCHIVED';
      return [...cells(row), archived ? 'Arsip' : 'Aktif', ...(canEdit ? [h('div', {},
        extra?.(row), button('Ubah', () => save(row, reload)),
        button(archived ? 'Aktifkan' : 'Arsipkan', ask(archived ? null : { title: `Arsipkan ${row.name}?`, text: 'Data tidak muncul di pilihan baru. Bisa diaktifkan lagi.', label: 'Arsipkan', danger: true },
          () => run(() => api(`${url}/${row.id}`, 'PATCH', { status: archived ? 'ACTIVE' : 'ARCHIVED' }),
            archived ? 'Data diaktifkan' : 'Data diarsipkan', reload))))] : [])];
    }, true, filters);
}

const description = { name: 'description', label: 'Deskripsi', nullable: true };

export const categories = (view) => crud(view, {
  heading: 'Kategori', url: '/categories', canEdit: true, fields: [name, description],
  headers: ['Nama', 'Deskripsi'], cells: (r) => [r.name, r.description],
});

export const locations = (view) => crud(view, {
  heading: 'Lokasi', url: '/locations', canEdit: true,
  fields: [name, { name: 'room_code', label: 'Kode ruang', nullable: true }, description],
  headers: ['Nama', 'Kode ruang'], cells: (r) => [r.name, r.room_code],
});

export const nameCell = (r) => h('div', { class: 'name-cell' },
  r.image_path ? h('img', { src: `/api/items/${r.id}/image`, alt: '' }) : h('div', { class: 'ph' }),
  h('div', {}, h('strong', {}, r.name), h('span', { class: 'tag' }, r.item_code)));

export async function items(view, { user }) {
  // Pilihan dropdown dibatasi 100 data pertama.
  const [cats, locs] = await Promise.all([api('/categories?limit=100'), api('/locations?limit=100')]);
  const options = (list) => list.items.filter((x) => x.status === 'ACTIVE').map((x) => [x.id, x.name]);
  const find = (list, id) => list.items.find((x) => x.id === id)?.name;
  return crud(view, {
    heading: 'Barang', url: '/items', canEdit: user.role !== 'PEMINJAM',
    fields: [
      { name: 'item_code', label: 'Kode barang', required: true }, name,
      { name: 'category_id', label: 'Kategori', options: options(cats), number: true, required: true },
      { name: 'location_id', label: 'Lokasi', options: [['', 'Tanpa lokasi'], ...options(locs)], number: true, nullable: true },
      { name: 'minimum_stock', label: 'Stok minimum', type: 'number', number: true }, description,
    ],
    filters: [
      { name: 'category_id', label: 'Kategori', options: options(cats) },
      { name: 'location_id', label: 'Lokasi', options: options(locs) },
      { name: 'status', label: 'Status', options: [['ACTIVE', 'Aktif'], ['ARCHIVED', 'Arsip']] },
    ],
    extra: (r) => button('Detail', () => itemDetail(r, find(cats, r.category_id), find(locs, r.location_id), user)),
    headers: ['Barang', 'Kategori', 'Lokasi', 'Stok'],
    cells: (r) => [nameCell(r), find(cats, r.category_id), find(locs, r.location_id), stockBar(r)],
  });
}

async function itemDetail(item, category, location, user) {
  const history = user.role === 'PEMINJAM' ? null : await api(`/items/${item.id}/stock-history?limit=10`).catch(() => null);
  const row = (label, value) => h('div', { class: 'kv' }, h('span', {}, label), h('strong', {}, value ?? '-'));
  openInfo(item.name, h('div', {},
    h('div', { class: 'name-cell mb-3' }, item.image_path ? h('img', { src: `/api/items/${item.id}/image`, alt: '' }) : h('div', { class: 'ph' }), h('span', { class: 'tag' }, item.item_code)),
    row('Kategori', category), row('Lokasi', location), row('Deskripsi', item.description), row('Stok minimum', String(item.minimum_stock)),
    h('div', { class: 'my-3' }, stockBar(item, true), h('div', { class: 'sline' }, `Tersedia ${item.available_stock}, dipinjam ${item.borrowed_stock}, rusak ${item.damaged_stock}, hilang ${item.lost_stock}, total ${item.total_stock}`)),
    history && h('div', {}, h('h3', { class: 'h6' }, 'Riwayat pergerakan stok'),
      table(['Jenis', 'Jumlah', 'Oleh', 'Catatan'], history.items.map((m) => [m.movement_type, String(m.quantity), m.actor_name, m.notes]), 'Belum ada pergerakan.'))));
}
