# Smart Inventory (Fase 1-10 + fitur lanjutan)

Butuh: Node.js 22+ (disarankan 24 LTS), MySQL 8.0.16+ (bukan MariaDB).

```bash
cd backend
npm install
cp .env.example .env   # isi DB_*, ADMIN_*, SESSION_SECRET (min. 32 karakter)
npm run db:init
npm run db:seed
npm start              # cek http://localhost:3000/api/health
npm run db:init:test   # sekali saja, database test terpisah
npm test
```

Script database ada di `backend/scripts/` (agar memakai dependency backend). SQL di `database/`.

## API Fase 2
Request POST/PATCH wajib header `X-CSRF-Token` (ambil dari `GET /api/auth/csrf`; setelah login pakai `data.csrfToken`).

## API Fase 3
`/api/categories`, `/api/locations`, `/api/items`. Query: `page`, `limit`, `q`, `status`; barang juga `category_id`, `location_id`.

## API Fase 4
`GET/POST /api/borrowings`, `GET /api/borrowings/:id`, `PATCH /api/borrowings/:id/{approve,reject,cancel}`.

## API Fase 5
`GET/POST /api/returns`, `POST /api/items/:id/{damage,lost,repair}`.

## API Fase 6
`GET/POST /api/stock-receipts`, `POST /api/stock-adjustments` (Admin), `GET /api/items/:id/stock-history`.

Header `Idempotency-Key` wajib untuk POST: stock-receipts, stock-adjustments, returns, items/:id/{damage,lost,repair}.
Satu aksi = satu key. Retry memakai key yang sama.

## API Fase 7
`GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`.
Job pengingat: saat server start dan tiap 07:00 WIB.

## API Fase 8
`GET /api/dashboard/{summary,charts}`, `GET /api/reports/{inventory,borrowings,returns,stock-movements}?from=&to=&format=json|pdf|xlsx`, `GET /api/activity-logs` (Admin).

## UI
Buka `http://localhost:3000`.

Panduan instalasi, backup, keterbatasan: `docs/panduan.md`.

## Fitur lanjutan (backend)
- Migrasi: `npm run db:migrate` (juga `db:migrate:test`). Tes menjalankannya otomatis untuk database test.
- `PATCH /api/auth/password`, `POST /api/auth/{forgot-password,verify-otp,reset-password}`.
- `POST|GET|DELETE /api/auth/me/avatar`, `GET /api/login-history` (Admin), `GET /api/borrowers` (Admin/Petugas).
- `GET|PATCH /api/settings` (PATCH: Admin), `GET /api/loss-reports`, `PATCH /api/loss-reports/:id/{approve,reject}` (Admin).
- `PATCH /api/borrowings/:id/approve` boleh membawa `borrow_date` / `due_date` baru.
- `POST|GET /api/return-details/:id/evidence`.
- `POST /api/items/:id/lost` sekarang membuat laporan (stok berubah setelah Admin menyetujui).
- Email OTP: isi `SMTP_*` di `.env`. Tanpa SMTP (bukan production) kode dicetak di konsol server.

## Data contoh
`npm run db:seed:demo` mengisi data kecil di semua tabel bisnis (10 barang, 9 akun, 9 peminjaman, dst.).
Database harus kosong; atau pakai `npm run db:seed:demo -- --reset` untuk mengganti data lama (akun Admin dipertahankan).
Password semua akun contoh: `Password123` (rudi@demo.sekolah.id = Petugas, budi@demo.sekolah.id = Peminjam).
