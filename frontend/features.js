import { api } from './api.js';
import { h, icon, button, form, openForm, notify, pageHeader, ask } from './ui.js';
import { listing, authCard } from './pages.js';

const WIB = { timeZone: 'Asia/Jakarta' };
const when = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...WIB });
const field = { password: { name: 'password', label: 'Password baru (min. 8 karakter)', type: 'password', required: true },
  confirm: { name: 'confirm', label: 'Ulangi password baru', type: 'password', required: true } };
const matches = (d) => {
  if (d.password !== d.confirm) throw new Error('Konfirmasi password tidak sama.');
};

// ---------- Lupa password: email, kode, password baru, selesai ----------
export function forgot(view) {
  let email = '';
  let token = '';
  const progress = (n) => h('div', { class: 'progress-steps', role: 'img', 'aria-label': `Langkah ${n} dari 4` },
    [1, 2, 3, 4].map((i) => h('i', { class: i <= n ? 'on' : '' })));
  const card = (stepNo, ...content) => view.replaceChildren(authCard(null, null, progress(stepNo), ...content));
  const back = h('p', { class: 'auth-foot' }, h('a', { href: '#login' }, 'Kembali ke halaman masuk'));

  const stepEmail = () => card(1, h('h1', { class: 'auth-title' }, 'Lupa password'),
    h('p', { class: 'text-secondary' }, 'Masukkan email akun Anda. Kode 6 digit akan dikirim jika email terdaftar.'),
    form([{ name: 'email', label: 'Email', type: 'email', required: true, icon: 'mail' }], 'Kirim kode', async (d) => {
      email = d.email;
      await api('/auth/forgot-password', 'POST', { email });
      stepCode();
    }), back);

  const stepCode = () => card(2, h('h1', { class: 'auth-title' }, 'Masukkan kode'),
    h('p', { class: 'text-secondary' }, `Jika ${email} terdaftar, kode sudah dikirim dan berlaku 10 menit.`),
    form([{ name: 'otp', label: 'Kode 6 digit', required: true, attrs: { inputmode: 'numeric', maxlength: 6, pattern: '[0-9]{6}', autocomplete: 'one-time-code' } }], 'Verifikasi', async (d) => {
      token = (await api('/auth/verify-otp', 'POST', { email, otp: d.otp })).reset_token;
      stepPassword();
    }),
    h('div', { class: 'mt-2' }, button('Kirim ulang kode', async () => {
      await api('/auth/forgot-password', 'POST', { email }).catch(() => {});
      notify('Jika email terdaftar, kode baru telah dikirim.');
    }), button('Ganti email', stepEmail)), back);

  const stepPassword = () => card(3, h('h1', { class: 'auth-title' }, 'Buat password baru'),
    form([{ ...field.password, icon: 'lock' }, { ...field.confirm, icon: 'lock' }], 'Simpan password', async (d) => {
      matches(d);
      await api('/auth/reset-password', 'POST', { email, reset_token: token, password: d.password });
      stepDone();
    }));

  const stepDone = () => card(4, h('div', { class: 'success-note' }, h('span', { class: 'stat-icon tone-ok' }, icon('check', 24)),
    h('h1', { class: 'auth-title' }, 'Password berhasil diubah'), h('p', { class: 'text-secondary' }, 'Silakan masuk dengan password baru.'),
    h('a', { class: 'btn btn-primary', href: '#login' }, 'Masuk')));
  stepEmail();
}

// ---------- Pengaturan sistem (Admin) ----------
export async function settings(view) {
  const current = await api('/settings');
  const num = (name, label, min, max, hint) => ({ name, label: `${label} (${hint})`, type: 'number', number: true, required: true, attrs: { min, max } });
  view.replaceChildren(pageHeader('Pengaturan', 'Atur aturan peminjaman yang berlaku untuk semua pengajuan baru.'),
    h('section', { class: 'panel narrow-panel' }, form([
      num('min_advance_days', 'Jeda minimal pengajuan', 0, 30, 'hari sebelum tanggal mulai'),
      num('max_borrow_days', 'Durasi peminjaman maksimal', 1, 365, 'hari'),
      num('max_active_borrowings', 'Peminjaman aktif maksimal per peminjam', 1, 50, 'termasuk yang menunggu persetujuan'),
    ], 'Simpan pengaturan', async (d) => {
      await api('/settings', 'PATCH', d);
      notify('Pengaturan disimpan. Berlaku untuk pengajuan berikutnya.');
    }, current)));
}

// ---------- Riwayat login (Admin) ----------
const device = (ua = '') => {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser lain';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return ua ? `${browser}${os ? `, ${os}` : ''}` : '-';
};

export const logins = (view) => listing(view, 'Riwayat Login', '/login-history', () => null,
  ['Waktu', 'Pengguna', 'Role', 'IP', 'Perangkat', 'Hasil'],
  (l) => [when(l.created_at), h('div', {}, h('strong', {}, l.name ?? 'Tidak dikenal'), h('div', { class: 'sline' }, l.email)), l.role ?? '-', l.ip_address,
    device(l.user_agent), h('span', { class: `pill ${l.success ? 'good' : 'bad'}` }, l.success ? 'Berhasil' : 'Gagal')],
  true, [
    { name: 'success', label: 'Hasil', options: [['true', 'Berhasil'], ['false', 'Gagal']] },
    { name: 'from', label: 'Dari tanggal', type: 'date' },
    { name: 'to', label: 'Sampai tanggal', type: 'date' },
  ]);

// ---------- Data peminjam (Petugas, hanya baca) ----------
export const borrowers = (view) => listing(view, 'Data Peminjam', '/borrowers', () => null,
  ['Nama', 'Email', 'Telepon', 'Status', 'Peminjaman berjalan'],
  (u) => [u.name, u.email, u.phone, u.status, String(u.active_borrowings)]);

// ---------- Laporan kehilangan ----------
export function losses(view, { user }) {
  const decide = (id, action, body, reload, message) => async () => {
    try {
      await api(`/loss-reports/${id}/${action}`, 'PATCH', body);
      notify(message);
      await reload();
    } catch (err) {
      notify(err.message, 'danger');
    }
  };
  return listing(view, 'Laporan Kehilangan', '/loss-reports', () => null,
    ['Kode', 'Barang', 'Jumlah', 'Pelapor', 'Alasan', 'Status', 'Aksi'],
    (r, reload) => [r.report_code, r.item_name, String(r.quantity), r.reporter_name, r.rejection_reason ? `${r.reason} (ditolak: ${r.rejection_reason})` : r.reason, r.status,
      user.role === 'ADMIN' && r.status === 'PENDING_APPROVAL' ? h('div', {},
        button('Setujui', ask({ title: `Setujui ${r.report_code}?`, text: `Stok ${r.item_name} berkurang ${r.quantity} dan dicatat hilang.`, label: 'Setujui' }, decide(r.id, 'approve', undefined, reload, 'Laporan disetujui')), 'primary'),
        button('Tolak', () => openForm('Tolak laporan', [{ name: 'reason', label: 'Alasan penolakan', required: true }], 'Tolak', async (d) => {
          await api(`/loss-reports/${r.id}/reject`, 'PATCH', d);
          notify('Laporan ditolak');
          await reload();
        }), 'outline-danger')) : null],
    false, [{ name: 'status', label: 'Status', options: [['PENDING_APPROVAL', 'Menunggu persetujuan'], ['APPROVED', 'Disetujui'], ['REJECTED', 'Ditolak']] }]);
}
