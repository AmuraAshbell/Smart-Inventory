-- Smart Inventory schema (MySQL 8.0.16+). Database dibuat oleh `npm run db:init`.
SET NAMES utf8mb4;
-- Non-destructive schema: no DROP TABLE statements are included.

CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN','PETUGAS','PEMINJAM') NOT NULL DEFAULT 'PEMINJAM',
  status ENUM('PENDING','ACTIVE','REJECTED','INACTIVE') NOT NULL DEFAULT 'PENDING',
  phone VARCHAR(20) NULL,
  approved_by INT UNSIGNED NULL,
  approved_at DATETIME NULL,
  rejection_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, status),
  KEY idx_users_approved_by (approved_by),
  CONSTRAINT fk_users_approved_by
    FOREIGN KEY (approved_by) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description TEXT NULL,
  status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE locations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  room_code VARCHAR(30) NULL,
  description TEXT NULL,
  status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_locations_room_code (room_code),
  KEY idx_locations_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_code VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NULL,
  description TEXT NULL,
  image_path VARCHAR(255) NULL,
  total_stock INT UNSIGNED NOT NULL DEFAULT 0,
  available_stock INT UNSIGNED NOT NULL DEFAULT 0,
  borrowed_stock INT UNSIGNED NOT NULL DEFAULT 0,
  damaged_stock INT UNSIGNED NOT NULL DEFAULT 0,
  lost_stock INT UNSIGNED NOT NULL DEFAULT 0,
  minimum_stock INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_items_item_code (item_code),
  KEY idx_items_category_status (category_id, status),
  KEY idx_items_location (location_id),
  KEY idx_items_name (name),
  CONSTRAINT fk_items_category
    FOREIGN KEY (category_id) REFERENCES categories(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_items_location
    FOREIGN KEY (location_id) REFERENCES locations(id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_items_stock_balance CHECK (
    total_stock = available_stock + borrowed_stock + damaged_stock + lost_stock
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE borrowings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  borrowing_code VARCHAR(50) NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  approved_by INT UNSIGNED NULL,
  borrow_date DATE NOT NULL,
  due_date DATE NOT NULL,
  purpose TEXT NOT NULL,
  status ENUM(
    'PENDING','APPROVED','REJECTED','PARTIALLY_RETURNED',
    'RETURNED','COMPLETED','CANCELLED'
  ) NOT NULL DEFAULT 'PENDING',
  rejection_reason TEXT NULL,
  approved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_borrowings_code (borrowing_code),
  KEY idx_borrowings_user_status (user_id, status),
  KEY idx_borrowings_due_status (due_date, status),
  KEY idx_borrowings_approved_by (approved_by),
  CONSTRAINT fk_borrowings_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_borrowings_approved_by
    FOREIGN KEY (approved_by) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_borrowings_dates CHECK (due_date >= borrow_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE borrowing_details (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  borrowing_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_borrowing_details_borrowing (borrowing_id),
  KEY idx_borrowing_details_item (item_id),
  CONSTRAINT fk_borrowing_details_borrowing
    FOREIGN KEY (borrowing_id) REFERENCES borrowings(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_borrowing_details_item
    FOREIGN KEY (item_id) REFERENCES items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_borrowing_details_quantity CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE returns (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  return_code VARCHAR(50) NOT NULL,
  borrowing_id INT UNSIGNED NOT NULL,
  received_by INT UNSIGNED NOT NULL,
  returned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_returns_code (return_code),
  KEY idx_returns_borrowing_date (borrowing_id, returned_at),
  KEY idx_returns_received_by (received_by),
  CONSTRAINT fk_returns_borrowing
    FOREIGN KEY (borrowing_id) REFERENCES borrowings(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_returns_received_by
    FOREIGN KEY (received_by) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE return_details (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  return_id INT UNSIGNED NOT NULL,
  borrowing_detail_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  condition_status ENUM('GOOD','DAMAGED','LOST') NOT NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_return_details_return (return_id),
  KEY idx_return_details_borrowing_detail (borrowing_detail_id),
  CONSTRAINT fk_return_details_return
    FOREIGN KEY (return_id) REFERENCES returns(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_return_details_borrowing_detail
    FOREIGN KEY (borrowing_detail_id) REFERENCES borrowing_details(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_return_details_quantity CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stock_receipts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  receipt_code VARCHAR(50) NOT NULL,
  received_by INT UNSIGNED NOT NULL,
  source_type ENUM('PURCHASE','DONATION','GRANT','OTHER') NOT NULL,
  source_name VARCHAR(150) NULL,
  received_date DATE NOT NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stock_receipts_code (receipt_code),
  KEY idx_stock_receipts_date (received_date),
  KEY idx_stock_receipts_received_by (received_by),
  CONSTRAINT fk_stock_receipts_received_by
    FOREIGN KEY (received_by) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stock_receipt_details (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  receipt_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  notes TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_stock_receipt_details_receipt (receipt_id),
  KEY idx_stock_receipt_details_item (item_id),
  CONSTRAINT fk_stock_receipt_details_receipt
    FOREIGN KEY (receipt_id) REFERENCES stock_receipts(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_stock_receipt_details_item
    FOREIGN KEY (item_id) REFERENCES items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_stock_receipt_details_quantity CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stock_movements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  movement_type ENUM('IN','BORROW','RETURN','DAMAGE','LOST','REPAIR','ADJUSTMENT') NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  from_bucket ENUM('AVAILABLE','BORROWED','DAMAGED','LOST') NULL,
  to_bucket ENUM('AVAILABLE','BORROWED','DAMAGED','LOST') NULL,
  reference_type VARCHAR(50) NULL,
  reference_id INT UNSIGNED NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stock_movements_item_date (item_id, created_at),
  KEY idx_stock_movements_user (user_id),
  KEY idx_stock_movements_reference (reference_type, reference_id),
  CONSTRAINT fk_stock_movements_item
    FOREIGN KEY (item_id) REFERENCES items(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_stock_movements_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_stock_movements_quantity CHECK (quantity > 0),
  CONSTRAINT chk_stock_movements_bucket CHECK (NOT (from_bucket <=> to_bucket))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  type ENUM('REGISTRATION','BORROWING','APPROVAL','RETURN','DUE_REMINDER','OVERDUE') NOT NULL,
  title VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  reference_type VARCHAR(50) NULL,
  reference_id INT UNSIGNED NULL,
  dedupe_key VARCHAR(150) NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notifications_dedupe_key (dedupe_key),
  KEY idx_notifications_user_read_date (user_id, is_read, created_at),
  KEY idx_notifications_reference (reference_type, reference_id),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE activity_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NULL,
  entity_id INT UNSIGNED NULL,
  description TEXT NULL,
  ip_address VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_logs_user_date (user_id, created_at),
  KEY idx_activity_logs_entity (entity_type, entity_id),
  KEY idx_activity_logs_action_date (action, created_at),
  CONSTRAINT fk_activity_logs_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Compatible with common express-mysql-session schema expectations.
-- Confirm the selected session-store package's exact schema before production use.
CREATE TABLE sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  expires INT UNSIGNED NOT NULL,
  data MEDIUMTEXT NULL,
  PRIMARY KEY (session_id),
  KEY idx_sessions_expires (expires)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE idempotency_keys (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  endpoint VARCHAR(100) NOT NULL,
  idem_key VARCHAR(64) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_status SMALLINT UNSIGNED NULL,
  response_body JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_idempotency (user_id, endpoint, idem_key),
  CONSTRAINT fk_idempotency_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
