// Semua teks masuk lewat textContent/atribut, bukan innerHTML (aman dari XSS).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false) el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const button = (label, onclick, style = 'outline-secondary') =>
  h('button', { type: 'button', class: `btn btn-sm btn-${style} me-1`, onclick }, label);

let toastTimer;
export function notify(text, type = 'success') {
  clearTimeout(toastTimer);
  document.querySelector('#message').replaceChildren(text ? h('div', { class: `alert alert-${type}` }, text) : '');
  if (text && type === 'success') toastTimer = setTimeout(() => notify(''), 4000);
}

// Bar stok: tersedia, dipinjam, rusak, hilang. Warna sama di semua halaman.
export function stockBar(r, large = false) {
  const parts = [['s-av', 'Tersedia', r.available_stock], ['s-bo', 'Dipinjam', r.borrowed_stock],
    ['s-da', 'Rusak', r.damaged_stock], ['s-lo', 'Hilang', r.lost_stock]];
  const total = Number(r.total_stock);
  const summary = parts.map(([, label, n]) => `${label} ${n}`).join(', ');
  const bar = h('div', { class: `sbar${large ? ' lg' : ''}`, role: 'img', 'aria-label': summary, title: summary },
    ...parts.filter(([, , n]) => total && n > 0).map(([cls, , n]) => h('i', { class: cls, style: `width:${(n / total) * 100}%` })));
  if (large) return bar;
  const others = parts.slice(1).filter(([, , n]) => n > 0).map(([, label, n]) => `${label.toLowerCase()} ${n}`).join(', ');
  return h('div', {}, bar, h('div', { class: 'sline' }, total ? `Tersedia ${r.available_stock} dari ${total}${others ? `, ${others}` : ''}` : 'Belum ada stok'));
}

const labels = {
  PENDING: ['Menunggu', 'wait'], APPROVED: ['Disetujui', 'info'], REJECTED: ['Ditolak', 'bad'],
  PARTIALLY_RETURNED: ['Kembali sebagian', 'wait'], RETURNED: ['Dikembalikan', 'good'],
  COMPLETED: ['Selesai', 'good'], CANCELLED: ['Dibatalkan', 'mute'],
  ACTIVE: ['Aktif', 'good'], INACTIVE: ['Nonaktif', 'mute'], ARCHIVED: ['Arsip', 'mute'],
  Aktif: ['Aktif', 'good'], Arsip: ['Arsip', 'mute'],
  ADMIN: ['Admin', 'info'], PETUGAS: ['Petugas', 'info'], PEMINJAM: ['Peminjam', 'mute'],
  GOOD: ['Baik', 'good'], DAMAGED: ['Rusak', 'wait'], PENDING_APPROVAL: ['Menunggu persetujuan', 'wait'],
  IN: ['Masuk', 'good'], BORROW: ['Dipinjam', 'info'], RETURN: ['Kembali', 'good'], DAMAGE: ['Rusak', 'wait'],
  LOST: ['Hilang', 'bad'], REPAIR: ['Perbaikan', 'good'], ADJUSTMENT: ['Penyesuaian', 'mute'],
};
const cell = (value) => {
  if (typeof value !== 'string' || !Object.hasOwn(labels, value)) return value ?? '-';
  const [text, tone] = labels[value];
  return h('span', { class: `pill ${tone}` }, text);
};

export const table = (headers, rows, emptyText = 'Belum ada data.') =>
  h('div', { class: 'table-responsive bg-white' },
    h('table', { class: 'table align-middle mb-0' },
      h('thead', {}, h('tr', {}, headers.map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.length
        ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { 'data-label': headers[i] }, cell(c)))))
        : h('tr', {}, h('td', { colspan: headers.length, class: 'empty' }, emptyText)))));

// field: { name, label, type, required, options: [[value, label]], number }
export function form(fields, submitLabel, onSubmit, values = {}) {
  const error = h('div', { class: 'text-danger mb-2', role: 'alert' });
  const lines = {};
  const controls = fields.map((f) => {
    if (f.type === 'lines') {
      const box = h('div');
      const add = () => box.append(h('div', { class: 'd-flex gap-2 mb-1' },
        h('select', { class: 'form-select', 'aria-label': 'Barang' }, f.choices.map(([v, l]) => h('option', { value: v }, l))),
        h('input', { class: 'form-control w-25', type: 'number', min: 1, value: 1, required: true, 'aria-label': 'Jumlah' })));
      add();
      lines[f.name] = () => [...box.children].map((row) => ({
        item_id: Number(row.children[0].value), quantity: Number(row.children[1].value),
      }));
      return h('div', { class: 'mb-2' }, h('div', { class: 'form-label' }, f.label), box, button('Tambah baris', add));
    }
    const attrs = { name: f.name, id: `f-${f.name}`, required: f.required };
    if (f.type === 'checkbox') {
      const box = h('input', { ...attrs, class: 'form-check-input', type: 'checkbox' });
      box.checked = Boolean(values[f.name]);
      return h('div', { class: 'form-check mb-3' }, box, h('label', { class: 'form-check-label', for: attrs.id }, f.label));
    }
    const control = f.options
      ? h('select', { ...attrs, class: 'form-select' }, f.options.map(([v, l]) => h('option', { value: v }, l)))
      : h('input', { ...attrs, ...(f.attrs ?? {}), class: 'form-control', type: f.type ?? 'text', min: f.type === 'number' ? 0 : undefined });
    control.value = values[f.name] ?? (f.options ? f.options[0]?.[0] ?? '' : '');
    let field = control;
    const addon = f.icon ? h('span', { class: 'input-group-text', 'aria-hidden': 'true' }, icon(f.icon, 16)) : null;
    if (addon) field = h('div', { class: 'input-group' }, addon, control);
    if (f.type === 'password') {
      const toggle = h('button', { type: 'button', class: 'btn btn-outline-secondary', 'aria-label': `Tampilkan ${f.label}` }, 'Tampilkan');
      toggle.addEventListener('click', () => {
        const hidden = control.type === 'password';
        control.type = hidden ? 'text' : 'password';
        toggle.textContent = hidden ? 'Sembunyikan' : 'Tampilkan';
      });
      field = h('div', { class: 'input-group' }, addon, control, toggle);
    }
    return h('div', { class: 'mb-2' }, h('label', { class: 'form-label', for: attrs.id }, f.label), field);
  });
  const submit = h('button', { class: 'btn btn-primary' }, submitLabel);
  return h('form', {
    async onsubmit(event) {
      event.preventDefault();
      submit.disabled = true;
      error.textContent = '';
      const data = {};
      const raw = new FormData(event.target);
      for (const f of fields) {
        if (lines[f.name]) {
          data[f.name] = lines[f.name]();
          continue;
        }
        if (f.type === 'checkbox') {
          data[f.name] = raw.has(f.name);
          continue;
        }
        const value = raw.get(f.name);
        if (value === '') {
          if (f.nullable) data[f.name] = null;
        } else data[f.name] = f.number ? Number(value) : value;
      }
      try {
        await onSubmit(data);
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    },
  }, controls, error, submit);
}

export function openForm(title, fields, submitLabel, onSubmit, values, intro = null) {
  const dialog = document.querySelector('#dialog');
  const body = form(fields, submitLabel, async (data) => {
    await onSubmit(data);
    dialog.close();
  }, values);
  body.append(button('Batal', () => dialog.close()));
  dialog.replaceChildren(h('h2', { class: 'h5' }, title), typeof intro === 'string' ? h('p', {}, intro) : intro, body);
  dialog.showModal();
}

export function openInfo(title, content) {
  const dialog = document.querySelector('#dialog');
  dialog.replaceChildren(h('h2', { class: 'h5' }, title), content, button('Tutup', () => dialog.close()));
  dialog.showModal();
}

const paths = {
  cube: 'M21 8 12 3 3 8v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  tag: 'M3 3h8l10 10-8 8L3 11z M7.5 7.5h.01',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  clipboard: 'M9 3h6v3H9z M7 5H5v16h14V5h-2 M9 12h6 M9 16h6',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  users: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M21 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  chart: 'M4 20V4 M4 20h16 M8 16v-5 M13 16V8 M18 16v-8',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.9 1.9 0 0 0 3.4 0',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  check: 'M20 6 9 17l-5-5',
  alert: 'M12 9v4 M12 17h.01 M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  undo: 'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  mail: 'M4 4h16v16H4z M4 6l8 7 8-7',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  flag: 'M4 22V4 M4 4h12l-2 4 2 4H4',
  sliders: 'M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
};

// Ikon dibuat lewat DOM SVG, bukan innerHTML.
export function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
  for (const d of paths[name].split(' M').map((x, i) => (i ? `M${x}` : x))) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

export const pageHeader = (title, description, ...actions) =>
  h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, title), description && h('p', {}, description)), h('div', { class: 'page-actions' }, actions));

export const statCard = (iconName, label, value, tone, note) =>
  h('div', { class: 'stat' }, h('span', { class: `stat-icon ${tone}` }, icon(iconName, 20)),
    h('div', {}, h('div', { class: 'stat-label' }, label), h('b', {}, String(value)), note && h('div', { class: 'stat-note' }, note)));

export const skeleton = (rows = 4) =>
  h('div', { class: 'skeleton', role: 'status', 'aria-label': 'Memuat data' }, Array.from({ length: rows }, () => h('i')));

export const emptyState = (title, text, action) =>
  h('div', { class: 'empty-state' }, h('strong', {}, title), text && h('p', {}, text), action);

export const errorState = (message, retry) =>
  h('div', { class: 'empty-state', role: 'alert' }, h('strong', {}, 'Data belum bisa dimuat'), h('p', {}, message), button('Coba lagi', retry, 'primary'));

// Konfirmasi untuk tindakan penting. Mengembalikan true jika disetujui.
export function confirmDialog({ title, text, label = 'Ya, lanjutkan', danger = false }) {
  const dialog = document.querySelector('#dialog');
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      dialog.close();
      resolve(value);
    };
    dialog.replaceChildren(h('h2', { class: 'h5' }, title), h('p', {}, text),
      h('div', { class: 'd-flex gap-2 justify-content-end' }, button('Batal', () => finish(false)),
        button(label, () => finish(true), danger ? 'danger' : 'primary')));
    dialog.addEventListener('close', () => finish(false), { once: true });
    dialog.showModal();
  });
}

// ask(opsi, aksi): jalankan aksi setelah konfirmasi. opsi null = langsung.
export const ask = (options, action) => async () => {
  if (!options || (await confirmDialog(options))) await action();
};
