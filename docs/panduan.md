# Instalasi, backup, dan keterbatasan

## Instalasi (Windows / Laragon)
1. Node.js 22+ dan MySQL 8.0.16+ (bukan MariaDB).
2. `cd backend`, `npm install`, `copy .env.example .env`.
3. Isi `DB_*`, `ADMIN_*`, `SESSION_SECRET` (min. 32 karakter acak).
4. `npm run db:init`, `npm run db:seed`, `npm start`. Update dari versi lama: `npm run db:migrate`.
   Untuk OTP lupa password, isi `SMTP_*` (tanpa SMTP, kode hanya tercetak di konsol saat non-production). Buka http://localhost:3000.
5. Setelah Admin dibuat, kosongkan `ADMIN_PASSWORD`.

## Data contoh (hanya untuk uji coba)
`npm run db:seed:demo -- --reset` menghapus data lama kecuali akun Admin. Jangan dijalankan di database produksi.

## Produksi
- `NODE_ENV=production` hanya di belakang HTTPS (reverse proxy satu lapis). Tanpa HTTPS login gagal karena cookie Secure.
- Pakai user MySQL khusus, bukan root.
- `npm install --omit=dev`.

## Backup (database dan foto harus bersamaan)
    mysqldump -u root -p --single-transaction --result-file=backup.sql smart_inventory
Salin juga folder `backend/uploads`. Simpan `.env` terpisah dan aman.

## Restore (ke database kosong)
    mysql -u root -p -e "CREATE DATABASE smart_inventory"
    mysql -u root -p smart_inventory -e "source backup.sql"
Kembalikan folder `backend/uploads`.

## Keterbatasan
- Kondisi LOST saat pengembalian belum lewat persetujuan Admin.
- Dropdown barang, kategori, lokasi maksimal 100 data.
- Laporan maksimal 5000 baris.
- Pengingat bisa terlewat jika server mati pada hari tersebut.
- Rate limit disimpan di memori; reset saat server restart.
- Tidak ada hapus permanen. ERD belum diperbarui (acuan: database/schema.sql).
- SRS tidak tersedia; acceptance criteria SRS belum diverifikasi.
