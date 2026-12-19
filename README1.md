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
