# SMART INVENTORY
# Technical Design Specification (TDS) — Final Draft v1.2

**Status:** Final draft for implementation planning  
**Project:** School Inventory Management System  
**Language:** Indonesian documentation; English identifiers in code/database  
**Frontend:** HTML, CSS, Vanilla JavaScript  
**Backend:** Node.js + Express.js  
**Database:** MySQL 8+ / InnoDB  
**Authentication:** Server-side sessions stored in MySQL

---

## 1. Tujuan dokumen

Dokumen ini menjadi acuan teknis untuk membangun Smart Inventory. Dokumen ini melengkapi SRS, ERD Final, dan SQL Database Design.

Dokumen ini mengatur arsitektur, modul, otorisasi, alur bisnis, API, validasi, keamanan, pengujian, dan tahapan implementasi. Dokumen ini tidak berarti aplikasi sudah diimplementasikan.

## 2. Ruang lingkup sistem

Smart Inventory adalah aplikasi web untuk mengelola inventaris sekolah dan proses peminjaman/pengembalian barang.

Jenis barang dapat mencakup:
- Peralatan kelas.
- Peralatan laboratorium.
- Komputer dan perangkat teknologi.
- Peralatan dan fasilitas sekolah lainnya.

### 2.1 Peran pengguna

1. **ADMIN** — pengelola utama sistem, pengguna, konfigurasi, dan seluruh data operasional.
2. **PETUGAS** — pelaksana operasional inventaris. Petugas juga berwenang menyetujui atau menolak permintaan peminjaman.
3. **PEMINJAM** — pengguna yang melihat katalog dan mengajukan peminjaman.

## 3. Keputusan desain yang telah dikonfirmasi

| Area | Keputusan |
|---|---|
| Frontend | HTML, CSS, Vanilla JavaScript |
| Backend | Node.js + Express.js |
| Database | MySQL |
| Role | ADMIN, PETUGAS, PEMINJAM |
| Registrasi publik | Hanya PEMINJAM; status awal PENDING |
| Aktivasi akun | Admin menyetujui/menolak pendaftaran |
| Admin pertama | Dibuat melalui bootstrap/seed privat |
| Model stok | Kuantitas agregat per item |
| Pengembalian | Mendukung pengembalian parsial |
| Persetujuan peminjaman | **ADMIN dan PETUGAS** |
| Foto barang | Upload gambar dengan validasi |
| Penerimaan stok | Dicatat sebagai stock receipt |
| Barang rusak/hilang | Dicatat dan memengaruhi saldo stok |
| Notifikasi | Tersimpan di database, termasuk pengingat dan keterlambatan |
| Laporan | PDF dan Excel |
| Grafik | Dashboard statistik |

## 4. Arsitektur aplikasi

```mermaid
flowchart TD
    U[Browser: Admin / Petugas / Peminjam]
    F[Frontend: HTML, CSS, Vanilla JS]
    API[Express REST API]
    AUTH[Session & Authorization Middleware]
    SVC[Business Services]
    DB[(MySQL)]
    JOB[Scheduled Jobs]
    FILES[Server Upload Storage]

    U --> F
    F -->|HTTPS + JSON + Session Cookie| API
    API --> AUTH
    AUTH --> SVC
    SVC --> DB
    SVC --> FILES
    JOB --> DB
```

### 4.1 Prinsip arsitektur

- Frontend tidak mengakses MySQL secara langsung.
- Semua akses data melewati Express API.
- Backend adalah sumber kebenaran untuk identitas, role, kepemilikan data, dan izin.
- Role yang dikirim browser tidak boleh dipercaya.
- Semua perubahan stok harus melalui service bisnis khusus.
- Perubahan stok dan pencatatan stock movement dilakukan dalam satu transaksi database.
- API menggunakan JSON dengan format respons yang konsisten.

## 5. Matriks otorisasi

Keterangan:
- **Penuh:** boleh melakukan tindakan.
- **Terbatas:** hanya sesuai batasan yang ditentukan.
- **Milik sendiri:** hanya data milik pengguna yang sedang login.
- **Tidak:** dilarang.

| Modul / Aksi | Admin | Petugas | Peminjam |
|---|---|---|---|
| Melihat dashboard | Penuh | Operasional | Ringkasan pribadi |
| Mengelola Admin/Petugas | Penuh | Tidak | Tidak |
| Menyetujui registrasi peminjam | Penuh | Tidak | Tidak |
| Melihat daftar pengguna | Penuh | Terbatas sesuai kebutuhan operasional | Tidak |
| Mengelola kategori/lokasi/item | Penuh | Penuh untuk tambah/ubah/arsip | Tidak |
| Melihat katalog dan stok | Penuh | Penuh | Penuh |
| Mengajukan peminjaman | Tidak wajib | Tidak wajib | Milik sendiri |
| Menyetujui peminjaman | **Penuh** | **Penuh** | Tidak |
| Menolak peminjaman | **Penuh** | **Penuh** | Tidak |
| Memproses pengembalian | Penuh | Penuh | Tidak |
| Melihat transaksi peminjaman | Penuh | Operasional | Milik sendiri |
| Mencatat penerimaan stok | Penuh | Penuh | Tidak |
| Mencatat rusak/hilang/repair | Penuh | Penuh | Tidak |
| Penyesuaian stok manual | Penuh | Tidak | Tidak |
| Penghapusan permanen data inventaris | Penuh sesuai kebijakan | Tidak | Tidak |
| Melihat stock movement | Penuh | Penuh | Tidak |
| Melihat notifikasi | Penuh | Penuh | Milik sendiri |
| Menandai notifikasi dibaca | Penuh | Penuh | Milik sendiri |
| Laporan PDF/Excel | Penuh | Operasional* | Tidak |
| Activity log | Penuh | Terbatas* | Tidak |
| Mengubah profil sendiri | Penuh | Penuh | Penuh |

Keputusan yang telah dikonfirmasi:
- Petugas boleh menambah, mengubah, dan mengarsipkan barang, kategori, serta lokasi.
- Petugas boleh mencatat penerimaan barang, kerusakan, kehilangan, dan perbaikan.
- Penyesuaian stok manual hanya boleh dilakukan Admin.
- Penghapusan permanen data inventaris hanya boleh dilakukan Admin sesuai kebijakan retensi; transaksi historis tidak boleh dihapus.
- Pengelolaan akun dan role tetap wewenang Admin.

Hak ekspor laporan Petugas dan batas cakupan data laporan masih menunggu konfirmasi.

### 5.1 Ketentuan persetujuan peminjaman

- Admin dan Petugas dapat melihat antrean permintaan berstatus `PENDING`.
- Keduanya dapat menyetujui atau menolak permintaan.
- Hanya satu keputusan final yang boleh berhasil untuk satu permintaan.
- Ketika dua petugas/admin memproses permintaan bersamaan, backend harus mencegah persetujuan ganda menggunakan transaksi dan penguncian baris transaksi.
- Backend harus memeriksa status masih `PENDING` sebelum menerima keputusan.
- Backend mencatat `approved_by` dan `approved_at` saat disetujui.
- Saat ditolak, backend menyimpan `rejection_reason`; `approved_by` dan `approved_at` tidak diisi.
- Peminjam tidak dapat mengubah status atau memanggil endpoint keputusan.
- Setiap keputusan dicatat dalam activity log.

## 6. Modul aplikasi

### 6.1 Authentication & User Management
- Register peminjam.
- Status aktivasi akun.
- Login/logout.
- Session management.
- Approval/rejection registrasi oleh Admin.
- Pembuatan akun Petugas oleh Admin.
- Role-based access control.

### 6.2 Master Data
- Kategori.
- Lokasi/ruangan.
- Barang.
- Foto barang.
- Status aktif/arsip.
- Pencarian, filter, dan pagination.

### 6.3 Borrowing Management
- Peminjam membuat permintaan.
- Admin/Petugas memeriksa detail dan ketersediaan.
- Admin/Petugas menyetujui atau menolak.
- Sistem mengurangi stok tersedia hanya saat persetujuan berhasil.
- Peminjam melihat status dan tanggal jatuh tempo.

### 6.4 Return Management
- Petugas/Admin membuat catatan pengembalian.
- Pengembalian dapat dilakukan bertahap.
- Setiap detail mencatat kuantitas dan kondisi GOOD, DAMAGED, atau LOST.
- Sistem memperbarui stok dan status transaksi.
- Barang rusak dapat dicatat kembali tersedia setelah proses repair.

### 6.5 Stock Receipt & Stock Control
- Pencatatan barang masuk.
- Pencatatan rusak/hilang.
- Perbaikan barang.
- Penyesuaian stok dengan alasan dan otorisasi.
- Riwayat pergerakan stok.

### 6.6 Notification
- Notifikasi registrasi.
- Notifikasi permintaan dan keputusan peminjaman.
- Notifikasi pengembalian.
- Pengingat jatuh tempo.
- Notifikasi keterlambatan.
- Status dibaca/belum dibaca.

### 6.7 Dashboard & Reports
- Statistik inventaris.
- Statistik transaksi.
- Grafik bulanan dan kategori.
- Laporan inventaris, peminjaman, pengembalian, dan pergerakan stok.
- Ekspor PDF dan Excel.

## 7. Aturan bisnis dan transaksi database

### 7.1 Persamaan saldo stok

Setiap item wajib menjaga persamaan:

`total_stock = available_stock + borrowed_stock + damaged_stock + lost_stock`

Contoh:
- Total: 20
- Tersedia: 12
- Dipinjam: 5
- Rusak: 2
- Hilang: 1

Jumlah di atas harus selalu seimbang.

### 7.2 Permintaan peminjaman

1. Peminjam mengirim permintaan dengan satu atau lebih detail item.
2. Backend memvalidasi kuantitas positif, item aktif, dan tanggal.
3. Permintaan dibuat dengan status `PENDING`.
4. Tidak ada perubahan stok pada tahap ini.
5. Notifikasi dikirim kepada Admin/Petugas yang berwenang.

### 7.3 Persetujuan oleh Admin atau Petugas

1. Backend mengautentikasi session.
2. Middleware memastikan role ADMIN atau PETUGAS.
3. Service memulai transaksi MySQL.
4. Baris borrowing dikunci dan status diperiksa masih `PENDING`.
5. Baris item yang diminta dikunci dalam urutan ID konsisten.
6. Backend memeriksa seluruh ketersediaan stok.
7. Jika semua item tersedia, pindahkan kuantitas dari `available_stock` ke `borrowed_stock`.
8. Buat stock movement untuk setiap item.
9. Ubah status menjadi `APPROVED`, isi `approved_by`, `approved_at`.
10. Commit transaksi dan buat notifikasi.
11. Jika ada kegagalan, rollback seluruh perubahan.

Jika stok tidak cukup untuk salah satu item, seluruh persetujuan dibatalkan. Jangan menyetujui sebagian detail secara diam-diam.

### 7.4 Penolakan peminjaman

- Hanya Admin/Petugas.
- Status wajib masih `PENDING`.
- Alasan penolakan wajib diisi.
- Stok tidak berubah.
- Simpan `rejection_reason`, status `REJECTED`, dan activity log.
- Kirim notifikasi kepada peminjam.

### 7.5 Pengembalian parsial

- Satu transaksi dapat memiliki banyak peristiwa pengembalian.
- Satu detail peminjaman dapat memiliki banyak detail pengembalian.
- Total kuantitas yang telah diselesaikan tidak boleh melebihi kuantitas yang dipinjam.
- GOOD: borrowed turun, available naik.
- DAMAGED: borrowed turun, damaged naik.
- LOST: borrowed turun, lost naik.
- LOST merupakan penyelesaian status barang yang hilang, bukan barang yang diterima secara fisik.

Status:
- `APPROVED`: belum ada pengembalian/penyelesaian.
- `PARTIALLY_RETURNED`: sebagian telah diselesaikan, masih ada outstanding.
- `RETURNED`: seluruh kuantitas diselesaikan dan tidak ada LOST.
- `COMPLETED`: seluruh kuantitas diselesaikan dan setidaknya ada LOST.
- `PENDING`, `REJECTED`, `CANCELLED`: mengikuti alur permintaan.

### 7.6 Penerimaan stok

- Buat stock receipt header dan detail.
- Tambah `total_stock` dan `available_stock`.
- Buat stock movement `IN`.
- Semua operasi dilakukan atomik.
- Gunakan idempotency protection agar retry tidak menggandakan stok.

### 7.7 Kerusakan, kehilangan, dan perbaikan

- Semua perubahan harus memiliki aktor, waktu, alasan, dan stock movement.
- Repair memindahkan damaged ke available; total stock tetap.
- Adjustment memerlukan alasan wajib dan hak akses khusus.
- Jangan menyediakan endpoint publik yang memungkinkan client mengubah kolom saldo stok secara langsung.

## 8. Desain database

Gunakan `ERD-Final.md` dan `SQL-Database-Design.sql` sebagai sumber kebenaran struktur database.

Jumlah tabel:
- 13 tabel operasional.
- 1 tabel dukungan session.
- Total 14 tabel.

Tabel:
1. users
2. categories
3. locations
4. items
5. borrowings
6. borrowing_details
7. returns
8. return_details
9. stock_receipts
10. stock_receipt_details
11. stock_movements
12. notifications
13. activity_logs
14. sessions

Catatan:
- `stock_movements.reference_type/reference_id` adalah referensi polimorfik dan divalidasi di service aplikasi.
- `return_details` menjadi sumber hitung kuantitas yang telah diselesaikan.
- `items` menyimpan saldo stok terkini; `stock_movements` menyimpan riwayat perubahan.
- Gunakan InnoDB, foreign key, index, CHECK constraints, dan transaksi.
- Pastikan versi MySQL target menegakkan CHECK constraints (MySQL 8.0.16+).

## 9. Desain API

Semua endpoint menggunakan prefix `/api`. Endpoint privat memerlukan session aktif. Endpoint admin/petugas harus memeriksa role dari session server.

### 9.1 Format respons umum

Sukses:
```json
{
  "success": true,
  "message": "Permintaan berhasil diproses",
  "data": {}
}
```

Gagal:
```json
{
  "success": false,
  "message": "Permintaan tidak dapat diproses",
  "errors": []
}
```

### 9.2 Auth
| Method | Endpoint | Akses |
|---|---|---|
| POST | `/api/auth/register` | Publik; hanya membuat PEMINJAM PENDING |
| POST | `/api/auth/login` | Publik; hanya akun ACTIVE |
| POST | `/api/auth/logout` | Login |
| GET | `/api/auth/me` | Login |

### 9.3 User management
| Method | Endpoint | Akses |
|---|---|---|
| GET | `/api/users` | Admin; Petugas terbatas jika disetujui |
| POST | `/api/users` | Admin; membuat akun staf |
| PATCH | `/api/users/:id/approve` | Admin |
| PATCH | `/api/users/:id/reject` | Admin |
| PATCH | `/api/users/:id/status` | Admin |

### 9.4 Master data
| Method | Endpoint | Akses |
|---|---|---|
| GET/POST | `/api/categories` | GET semua role login; POST Admin/Petugas |
| GET/PATCH/DELETE | `/api/categories/:id` | Admin/Petugas |
| GET/POST | `/api/locations` | GET semua role login; mutasi Admin/Petugas |
| GET/PATCH/DELETE | `/api/locations/:id` | Admin/Petugas |
| GET/POST | `/api/items` | GET semua role login; mutasi Admin/Petugas |
| GET/PATCH | `/api/items/:id` | GET semua role login; mutasi Admin/Petugas |
| POST | `/api/items/:id/image` | Admin/Petugas |
| GET | `/api/items/:id/stock-history` | Admin/Petugas |

DELETE master data harus berupa arsip/nonaktifkan jika sudah memiliki relasi historis. Jangan hard-delete barang yang pernah dipakai transaksi.

### 9.5 Borrowings
| Method | Endpoint | Akses |
|---|---|---|
| GET | `/api/borrowings` | Admin/Petugas; Peminjam hanya milik sendiri |
| POST | `/api/borrowings` | Peminjam |
| GET | `/api/borrowings/:id` | Admin/Petugas; Peminjam pemilik transaksi |
| PATCH | `/api/borrowings/:id/approve` | **Admin/Petugas** |
| PATCH | `/api/borrowings/:id/reject` | **Admin/Petugas** |
| PATCH | `/api/borrowings/:id/cancel` | Peminjam pemilik, jika masih memenuhi aturan pembatalan; Admin sesuai kebijakan |

Request approval tidak menerima `approved_by` dari browser. Backend mengambil user ID dari session aktif.

### 9.6 Returns
| Method | Endpoint | Akses |
|---|---|---|
| GET | `/api/returns` | Admin/Petugas; Peminjam dapat melihat ringkasan milik sendiri bila disediakan |
| POST | `/api/returns` | Admin/Petugas |

### 9.7 Stock receipt dan adjustment
| Method | Endpoint | Akses |
|---|---|---|
| GET/POST | `/api/stock-receipts` | GET Admin/Petugas; POST Admin/Petugas |
| POST | `/api/stock-adjustments` | Admin saja |
| GET | `/api/items/:id/stock-history` | Admin/Petugas |

### 9.8 Notifications
| Method | Endpoint | Akses |
|---|---|---|
| GET | `/api/notifications` | Login; hanya notifikasi milik sendiri |
| PATCH | `/api/notifications/:id/read` | Login; hanya milik sendiri |
| PATCH | `/api/notifications/read-all` | Login; hanya milik sendiri |

### 9.9 Dashboard, reports, logs
- `GET /api/dashboard/summary`
- `GET /api/dashboard/charts`
- `GET /api/reports/inventory`
- `GET /api/reports/borrowings`
- `GET /api/reports/returns`
- `GET /api/reports/stock-movements`
- `GET /api/activity-logs`

Role dan cakupan data harus ditetapkan pada setiap endpoint. Jangan mengandalkan pembatasan tampilan frontend.

## 10. Validasi dan keamanan

### 10.1 Authentication/session
- Password hash menggunakan bcrypt atau Argon2.
- Session ID diregenerasi setelah login.
- Cookie `HttpOnly`.
- Cookie `Secure` pada HTTPS.
- `SameSite` dikonfigurasi sesuai deployment.
- Session disimpan di MySQL dan memiliki expiry.
- Logout menghancurkan session server.
- Terapkan login rate limit.

### 10.2 Authorization
- Middleware autentikasi memverifikasi session.
- Middleware role memeriksa role dari data session/server.
- Periksa kepemilikan data untuk peminjam.
- Setiap endpoint harus deny-by-default.
- Jangan menerima role, user ID pelaku, atau status persetujuan dari payload client sebagai sumber otoritatif.

### 10.3 Database
- Gunakan parameterized queries.
- Validasi tipe, panjang, format, dan batas nilai input.
- Gunakan transaksi untuk operasi multi-tabel.
- Gunakan row locking untuk perubahan stok dan keputusan peminjaman yang bersamaan.
- Jangan menampilkan detail database atau stack trace kepada client.

### 10.4 CSRF dan HTTP
Karena autentikasi menggunakan cookie, implementasikan perlindungan CSRF untuk request yang mengubah data. Gunakan HTTPS pada deployment dan header keamanan yang sesuai.

### 10.5 Upload gambar
- Hanya JPG/JPEG/PNG/WebP.
- Maksimum awal 2 MB.
- Validasi MIME dan signature file, bukan ekstensi saja.
- Nama file acak.
- Simpan di lokasi yang tidak mengeksekusi file.
- Batasi akses upload dan cegah path traversal.
- Bersihkan file yang tidak lagi direferensikan sesuai kebijakan.

## 11. Notifikasi terjadwal

- Due reminder dibuat satu hari sebelum due date.
- Overdue dibuat setelah due date jika masih ada kuantitas outstanding.
- Job dapat berjalan berulang tanpa notifikasi ganda.
- Gunakan unique `dedupe_key`.
- Waktu acuan harus konsisten; rekomendasi zona waktu aplikasi `Asia/Jakarta` menunggu konfirmasi.
- Notifikasi disimpan di database dan bertahan setelah logout.

## 12. Struktur repository yang disarankan

```text
smart-inventory/
├── frontend/
│   ├── index.html
│   ├── login.html
│   ├── register.html
│   ├── pages/
│   │   ├── admin/
│   │   ├── staff/
│   │   └── borrower/
│   └── assets/
│       ├── css/
│       ├── js/
│       ├── images/
│       └── components/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── middlewares/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── validators/
│   │   ├── jobs/
│   │   ├── utils/
│   │   └── app.js
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── api/
│   ├── uploads/
│   ├── package.json
│   └── .env.example
├── database/
│   ├── schema.sql
│   └── seed/
├── docs/
│   ├── SRS.md
│   ├── ERD-Final.md
│   ├── TDS-Final.md
│   ├── use-case.md
│   └── testing-documentation.md
└── README.md
```

## 13. Pengujian dan acceptance criteria

### 13.1 Pengujian persetujuan peminjaman
- Admin dapat menyetujui permintaan PENDING.
- Petugas dapat menyetujui permintaan PENDING.
- Admin dapat menolak permintaan PENDING dengan alasan.
- Petugas dapat menolak permintaan PENDING dengan alasan.
- Peminjam tidak dapat memanggil endpoint approve/reject.
- User yang bukan Admin/Petugas menerima HTTP 403.
- Permintaan yang sudah diproses tidak dapat diproses ulang.
- Jika dua Admin/Petugas memproses permintaan yang sama secara bersamaan, hanya satu keputusan berhasil.
- `approved_by` dan `approved_at` cocok dengan aktor dan waktu persetujuan.
- Persetujuan gagal jika stok tidak mencukupi; seluruh saldo tetap sama.
- Setiap perubahan stok menghasilkan stock movement yang cocok.

### 13.2 Pengujian inti lainnya
- Registrasi menghasilkan PENDING.
- Akun PENDING/REJECTED/INACTIVE tidak dapat login.
- Admin dapat mengaktifkan peminjam.
- Peminjam tidak dapat mengakses data pengguna lain.
- CRUD master data mengikuti izin role.
- Partial return tidak dapat melebihi kuantitas yang dipinjam.
- GOOD/DAMAGED/LOST memperbarui saldo yang tepat.
- Repair memindahkan damaged ke available.
- Duplicate receipt tidak menggandakan stok.
- Notifikasi reminder/overdue tidak terduplikasi.
- File tidak valid ditolak.
- Export hanya memuat data sesuai izin.

### 13.3 Tool pengujian
- Vitest untuk unit/integration tests.
- Supertest untuk API tests.
- Manual testing untuk alur UI.
- Security tests untuk authorization, CSRF, session, upload, dan SQL injection.
- Uji concurrency untuk approval dan perubahan stok.

## 14. Roadmap implementasi

| Fase | Ruang lingkup | Syarat selesai |
|---:|---|---|
| 1 | Setup repository, environment, DB, schema, seed Admin | Server dan koneksi DB berjalan |
| 2 | Auth, session, role, registrasi, approval akun | Auth dan authorization tests lulus |
| 3 | CRUD kategori, lokasi, item | Validasi dan role tests lulus |
| 4 | Peminjaman dan approval Admin/Petugas | Stock transaction dan concurrency tests lulus |
| 5 | Pengembalian parsial, rusak/hilang, repair | Saldo dan status tests lulus |
| 6 | Receipt, adjustment, stock history | Idempotency dan audit tests lulus |
| 7 | Notifications dan scheduled jobs | Dedupe dan jadwal teruji |
| 8 | Dashboard, laporan, grafik | Role-scoped reports teruji |
| 9 | Upload foto dan penyempurnaan UI | Upload validation dan responsive checks lulus |
| 10 | QA/security hardening dan dokumentasi | Acceptance checklist lengkap |

Setiap fase harus diminta dan disetujui sebelum Claude melanjutkan ke fase berikutnya.

## 15. Keputusan yang masih terbuka sebelum TDS dibekukan

Keputusan persetujuan peminjaman dan hak operasional Petugas sudah final. Hal berikut belum dikonfirmasi:

1. **Hak operasional Petugas — DIKONFIRMASI:** Petugas boleh menambah/mengubah/mengarsipkan item, kategori, dan lokasi; mencatat receipt, kerusakan, kehilangan, serta repair.
2. **Penyesuaian stok — DIKONFIRMASI:** hanya Admin yang boleh melakukan penyesuaian stok manual.
3. **Tanggal peminjaman:** apakah peminjam memilih tanggal pinjam atau tanggal mulai ditetapkan saat approval?
4. **Multi-lokasi:** apakah satu transaksi boleh berisi barang dari beberapa lokasi?
5. **Zona waktu:** apakah sistem memakai `Asia/Jakarta`?
6. **Laporan Petugas:** apakah Petugas boleh mengekspor semua laporan operasional atau hanya laporan tertentu?

Keputusan yang sudah dikonfirmasi:
- Petugas dapat mengelola item/kategori/lokasi dan mencatat receipt, kerusakan, kehilangan, serta repair.
- Penyesuaian stok manual hanya Admin.

Rekomendasi untuk keputusan yang masih terbuka:
- Tanggal pinjam ditentukan ketika permintaan disetujui, sedangkan due date disepakati/ditetapkan pada pengajuan atau approval sesuai kebijakan sekolah.
- Satu transaksi boleh memuat barang dari beberapa lokasi.
- Zona waktu `Asia/Jakarta`.
- Petugas boleh mengekspor laporan operasional, bukan laporan administrasi pengguna.

TDS ini dapat menjadi dasar implementasi setelah keputusan terbuka dikonfirmasi.

---

# LAMPIRAN A — MASTER PROMPT CLAUDE

Kamu bertindak sebagai Senior Software Architect, Senior Full-Stack Engineer, Database Engineer, dan QA Engineer. Bantu saya membangun Smart Inventory, aplikasi manajemen inventaris sekolah.

## Stack wajib
- Frontend: HTML, CSS, Vanilla JavaScript. Jangan menggunakan React, Vue, Angular, atau framework frontend lain.
- Backend: Node.js + Express.js.
- Database: MySQL 8+ / InnoDB.
- API: REST API JSON.
- Authentication: server-side session dengan cookie dan MySQL session store.

## Sumber kebenaran
Ikuti dokumen:
1. SRS Smart Inventory terbaru.
2. ERD-Final.md.
3. SQL-Database-Design.sql.
4. TDS-Final.md.

Jangan mengubah nama tabel/kolom, relasi, status, role, atau aturan bisnis secara sepihak. Jika ada konflik, hentikan bagian yang terdampak, jelaskan konflik, usulkan solusi, dan minta persetujuan.

## Aturan role
- ADMIN: kontrol sistem penuh.
- PETUGAS: operasional inventaris, boleh mengelola item/kategori/lokasi (tambah, ubah, arsip), mencatat receipt/kerusakan/kehilangan/repair, dan **berhak menyetujui/menolak permintaan peminjaman**, sama seperti Admin. Petugas tidak boleh melakukan penyesuaian stok manual atau penghapusan permanen.
- PEMINJAM: mengajukan peminjaman dan mengakses data miliknya sendiri.
- Registrasi publik hanya menghasilkan PEMINJAM berstatus PENDING.
- Admin pertama dibuat melalui bootstrap privat.
- Peminjam PENDING/REJECTED/INACTIVE tidak dapat login.

## Aturan approval
- Hanya ADMIN dan PETUGAS yang dapat approve/reject borrowing.
- Status harus masih PENDING.
- `approved_by` diisi dari identitas session server, bukan payload client.
- `approved_at` dicatat oleh backend.
- Reject wajib memiliki alasan.
- Cegah double approval dengan transaksi dan row lock.
- Jika stok salah satu item tidak cukup, rollback seluruh approval.
- Catat stock movement dan activity log.

## Aturan stok
`total_stock = available_stock + borrowed_stock + damaged_stock + lost_stock`

Peminjaman PENDING tidak mengurangi stok. Approval memindahkan available ke borrowed secara atomik. GOOD return memindahkan borrowed ke available. DAMAGED memindahkan borrowed ke damaged. LOST memindahkan borrowed ke lost. Repair memindahkan damaged ke available tanpa mengubah total.

## Cara bekerja
1. Kerjakan satu fase pada satu waktu.
2. Sebelum coding, jelaskan file yang akan dibuat/diubah dan acceptance criteria.
3. Jangan membuat seluruh aplikasi sekaligus.
4. Gunakan parameterized queries dan validasi backend.
5. Terapkan authorization pada setiap endpoint.
6. Gunakan transaksi dan row lock untuk perubahan stok.
7. Jangan hard-delete transaksi historis.
8. Jangan menyimpan password plaintext atau secret di frontend.
9. Sertakan error handling yang aman.
10. Berikan penjelasan dalam Bahasa Indonesia yang mudah dipahami siswa pemula.
11. Jalankan test yang relevan dan laporkan hasil sebenarnya.
12. Jangan mengklaim test lulus jika belum dijalankan.
13. Setelah satu fase selesai, berhenti dan minta persetujuan sebelum fase berikutnya.

## Tugas awal
Jangan langsung coding. Baca seluruh dokumen, identifikasi konflik, daftar keputusan terbuka, dan usulkan urutan implementasi. Tunggu persetujuan saya.

---

# LAMPIRAN B — PROMPT PER FASE CLAUDE

1. **Setup:** Buat struktur repository, konfigurasi environment, koneksi MySQL, schema, dan seed Admin aman. Jangan buat modul bisnis.
2. **Auth:** Buat register/login/logout/session, role middleware, approval/rejection registrasi peminjam, dan tests.
3. **Master data:** Buat CRUD kategori, lokasi, item, pencarian, filter, pagination. Jangan izinkan perubahan saldo stok melalui CRUD item.
4. **Borrowing:** Buat request, approval/rejection oleh Admin dan Petugas, transaksi stok atomik, row lock, stock movement, dan concurrency tests.
5. **Return:** Buat partial return, GOOD/DAMAGED/LOST, status calculation, repair, dan tests.
6. **Stock control:** Buat stock receipt, adjustment sesuai izin, stock history, idempotency, dan audit.
7. **Notifications:** Buat notifikasi persisten, read/unread, due reminder, overdue job, dan dedupe.
8. **Dashboard/report:** Buat dashboard per role, chart, PDF/Excel, filter, dan role-scoped data.
9. **Upload/UI:** Buat upload foto aman, responsive UI, loading/empty/error states.
10. **QA:** Jalankan unit, integration, API, security, concurrency, dan manual tests. Laporkan bukti hasil.

