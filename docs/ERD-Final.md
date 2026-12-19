# Smart Inventory — Final ERD

```mermaid
erDiagram
    USERS ||--o{ BORROWINGS : creates
    USERS o|--o{ BORROWINGS : approves
    USERS ||--o{ RETURNS : receives
    USERS ||--o{ STOCK_RECEIPTS : records
    USERS ||--o{ STOCK_MOVEMENTS : performs
    USERS ||--o{ NOTIFICATIONS : receives
    USERS o|--o{ ACTIVITY_LOGS : generates
    USERS o|--o{ USERS : approves_registration

    CATEGORIES ||--o{ ITEMS : groups
    LOCATIONS o|--o{ ITEMS : stores

    BORROWINGS ||--|{ BORROWING_DETAILS : contains
    ITEMS ||--o{ BORROWING_DETAILS : requested_item

    BORROWINGS ||--o{ RETURNS : has_return_events
    RETURNS ||--|{ RETURN_DETAILS : contains
    BORROWING_DETAILS ||--o{ RETURN_DETAILS : resolves_quantity

    STOCK_RECEIPTS ||--|{ STOCK_RECEIPT_DETAILS : contains
    ITEMS ||--o{ STOCK_RECEIPT_DETAILS : received_item
    ITEMS ||--o{ STOCK_MOVEMENTS : movement_history

    USERS {
      int id PK
      varchar name
      varchar email UK
      varchar password_hash
      enum role
      enum status
      int approved_by FK
    }
    CATEGORIES {
      int id PK
      varchar name UK
    }
    LOCATIONS {
      int id PK
      varchar name
      varchar room_code UK
    }
    ITEMS {
      int id PK
      varchar item_code UK
      varchar name
      int category_id FK
      int location_id FK
      int total_stock
      int available_stock
      int borrowed_stock
      int damaged_stock
      int lost_stock
    }
    BORROWINGS {
      int id PK
      varchar borrowing_code UK
      int user_id FK
      int approved_by FK
      date borrow_date
      date due_date
      enum status
    }
    BORROWING_DETAILS {
      int id PK
      int borrowing_id FK
      int item_id FK
      int quantity
    }
    RETURNS {
      int id PK
      varchar return_code UK
      int borrowing_id FK
      int received_by FK
      datetime returned_at
    }
    RETURN_DETAILS {
      int id PK
      int return_id FK
      int borrowing_detail_id FK
      int quantity
      enum condition_status
    }
    STOCK_RECEIPTS {
      int id PK
      varchar receipt_code UK
      int received_by FK
      enum source_type
      date received_date
    }
    STOCK_RECEIPT_DETAILS {
      int id PK
      int receipt_id FK
      int item_id FK
      int quantity
    }
    STOCK_MOVEMENTS {
      int id PK
      int item_id FK
      int user_id FK
      enum movement_type
      int quantity
      varchar reference_type
      int reference_id
    }
    NOTIFICATIONS {
      int id PK
      int user_id FK
      enum type
      varchar dedupe_key UK
      boolean is_read
    }
    ACTIVITY_LOGS {
      int id PK
      int user_id FK
      varchar action
      varchar entity_type
      int entity_id
    }
    SESSIONS {
      varchar session_id PK
      int expires
      mediumtext data
    }
```

## Catatan relasi dan kardinalitas

- Satu kategori dapat memiliki banyak item; satu item wajib memiliki satu kategori.
- Satu lokasi dapat menyimpan banyak item; lokasi item boleh kosong.
- Satu peminjam dapat membuat banyak transaksi peminjaman.
- Satu transaksi peminjaman memiliki satu atau lebih detail item.
- Satu detail peminjaman dapat diselesaikan melalui beberapa detail pengembalian (partial return).
- Satu transaksi peminjaman dapat memiliki beberapa peristiwa pengembalian.
- Satu penerimaan stok memiliki satu atau lebih detail barang.
- Riwayat pergerakan stok menghubungkan item dan pengguna yang melakukan tindakan.
- `stock_movements.reference_type/reference_id` adalah referensi polimorfik untuk audit; relasi ini tidak memakai FK langsung dan harus divalidasi oleh service aplikasi.
- `sessions` adalah tabel dukungan session store, bukan tabel domain bisnis.
