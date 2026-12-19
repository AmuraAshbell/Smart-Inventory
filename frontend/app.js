import { api, loadToken } from './api.js';
import { h, icon, notify, skeleton } from './ui.js';
import * as base from './pages.js';
import * as operations from './operations.js';
import * as dashboards from './dashboards.js';
import * as flows from './flows.js';
import * as features from './features.js';

const pages = { ...base, ...operations, ...dashboards, ...flows, ...features };
const ALL = ['ADMIN', 'PETUGAS', 'PEMINJAM'];
const STAFF = ['ADMIN', 'PETUGAS'];
const ROLE = { ADMIN: 'Admin', PETUGAS: 'Petugas', PEMINJAM: 'Peminjam' };

// [id, ikon, label, role yang boleh, kelompok, label khusus role]
const menu = [
  ['dashboard', 'home', 'Dashboard', ALL, 0],
  ['items', 'cube', 'Inventaris', ALL, 0, { PEMINJAM: 'Katalog Barang' }],
  ['borrowings', 'clipboard', 'Peminjaman', ALL, 0, { PEMINJAM: 'Peminjaman Saya' }],
  ['returns', 'undo', 'Pengembalian', STAFF, 0],
  ['receipts', 'download', 'Stok Masuk', STAFF, 0],
  ['stock', 'alert', 'Stok & Insiden', STAFF, 0],
  ['losses', 'flag', 'Laporan Kehilangan', STAFF, 0],
  ['categories', 'tag', 'Kategori', STAFF, 1],
  ['locations', 'pin', 'Lokasi', STAFF, 1],
  ['users', 'users', 'Pengguna', ['ADMIN'], 1],
  ['borrowers', 'users', 'Data Peminjam', ['PETUGAS'], 1],
  ['reports', 'chart', 'Laporan', STAFF, 2, { PETUGAS: 'Laporan Operasional' }],
  ['activity', 'history', 'Riwayat Aktivitas', ['ADMIN'], 2],
  ['logins', 'lock', 'Riwayat Login', ['ADMIN'], 2],
  ['settings', 'sliders', 'Pengaturan', ['ADMIN'], 2],
  ['notifications', 'bell', 'Notifikasi', ALL, 2],
  ['profile', 'user', 'Profil Saya', ALL, 2],
];
const labelOf = (m, role) => m[5]?.[role] ?? m[2];
let user = null;

const setUser = (value) => {
  user = value;
  render();
};
const onLogin = (value) => {
  user = value;
  // Hash sama tidak memicu hashchange, jadi render langsung.
  if (location.hash === '#dashboard') render();
  else location.hash = '#dashboard';
};

async function logout() {
  await api('/auth/logout', 'POST');
  user = null;
  await loadToken();
  location.hash = '#login';
}

const initial = (u) => (u.avatar_path
  ? h('img', { class: 'avatar', src: `/api/auth/me/avatar?v=${u.avatar_path}`, alt: '' })
  : h('span', { class: 'avatar', 'aria-hidden': 'true' }, u.name.slice(0, 1).toUpperCase()));

function topbar(route, label) {
  const badge = h('span', { class: 'badge-count', hidden: true });
  const bell = h('a', { href: '#notifications', class: 'icon-btn', 'aria-label': 'Notifikasi', title: 'Notifikasi' }, icon('bell'), badge);
  api('/notifications?limit=1').then((d) => {
    if (d.unread_count > 0) {
      badge.textContent = d.unread_count > 99 ? '99+' : String(d.unread_count);
      badge.hidden = false;
      bell.setAttribute('aria-label', `Notifikasi, ${d.unread_count} belum dibaca`);
    }
  }).catch(() => {});

  const dropdown = h('div', { class: 'dropdown', hidden: true },
    h('a', { href: '#profile' }, icon('user', 16), 'Profil Saya'),
    h('button', { type: 'button', onclick: logout }, icon('logout', 16), 'Keluar'));
  const avatar = h('button', { type: 'button', class: 'avatar-btn', 'aria-haspopup': 'menu', 'aria-label': `Menu akun ${user.name}`,
    onclick: (e) => { e.stopPropagation(); dropdown.hidden = !dropdown.hidden; } }, initial(user));

  document.querySelector('#crumbs').replaceChildren(
    h('li', {}, 'Smart Inventory'), h('li', { 'aria-current': 'page' }, label));
  document.querySelector('#tools').replaceChildren(bell, h('div', { class: 'relative' }, avatar, dropdown));
}

async function render() {
  let route = location.hash.slice(1);
  const allowed = menu.filter((m) => user && m[3].includes(user.role));
  if (!user) route = ['register', 'forgot'].includes(route) ? route : 'login';
  else if (!allowed.some((m) => m[0] === route)) route = 'dashboard';

  document.body.classList.toggle('guest', !user);
  document.body.classList.remove('open');
  notify('');
  document.querySelector('#dialog').close();

  if (user) {
    const current = allowed.find((m) => m[0] === route);
    document.querySelector('#nav').replaceChildren(...allowed.flatMap((m, i) => [
      i > 0 && allowed[i - 1][4] !== m[4] && h('hr'),
      h('a', { href: `#${m[0]}`, 'aria-current': m[0] === route && 'page' }, icon(m[1]), labelOf(m, user.role)),
    ].filter(Boolean)));
    document.querySelector('#who').replaceChildren(initial(user), h('div', {}, h('strong', {}, user.name), h('span', {}, ROLE[user.role])));
    topbar(route, labelOf(current, user.role));
  }

  // Wadah baru tiap render agar respons lama tidak menimpa halaman aktif.
  const view = h('div', {}, skeleton());
  document.querySelector('#view').replaceChildren(view);
  try {
    view.replaceChildren();
    await pages[route](view, { user, onLogin, setUser });
  } catch (err) {
    if (err.status === 401 && user) {
      user = null;
      await loadToken();
      location.hash = '#login';
    } else notify(err.message, 'danger');
  }
}

document.querySelector('#logo').append(icon('cube', 20));
document.querySelector('#menu').append(icon('menu', 22));
document.querySelector('#menu').addEventListener('click', () => document.body.classList.toggle('open'));
document.querySelector('#scrim').addEventListener('click', () => document.body.classList.remove('open'));
document.addEventListener('click', () => document.querySelectorAll('.dropdown').forEach((d) => { d.hidden = true; }));
document.addEventListener('keydown', (e) => e.key === 'Escape' && document.body.classList.remove('open'));

await loadToken();
user = await api('/auth/me').then((d) => d.user).catch(() => null);
window.addEventListener('hashchange', render);
render();
