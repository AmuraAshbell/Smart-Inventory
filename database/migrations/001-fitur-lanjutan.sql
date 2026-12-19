-- Fitur lanjutan: foto profil, riwayat login, pengaturan, laporan kehilangan, reset password, catatan, bukti.
ALTER TABLE users ADD COLUMN avatar_path VARCHAR(255) NULL AFTER phone;

CREATE TABLE login_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  email VARCHAR(150) NOT NULL,
  success BOOLEAN NOT NULL,
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_login_history_created (created_at),
  KEY idx_login_history_user (user_id, created_at),
  CONSTRAINT fk_login_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE settings (
  setting_key VARCHAR(50) NOT NULL,
  setting_value INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO settings (setting_key, setting_value) VALUES
  ('min_advance_days', 0), ('max_borrow_days', 30), ('max_active_borrowings', 5);

CREATE TABLE loss_reports (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_code VARCHAR(40) NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  source_bucket ENUM('AVAILABLE','DAMAGED') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  reported_by INT UNSIGNED NOT NULL,
  status ENUM('PENDING_APPROVAL','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING_APPROVAL',
  decided_by INT UNSIGNED NULL,
  decided_at DATETIME NULL,
  rejection_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_loss_reports_code (report_code),
  KEY idx_loss_reports_status (status, created_at),
  CONSTRAINT chk_loss_reports_quantity CHECK (quantity > 0),
  CONSTRAINT fk_loss_reports_item FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_loss_reports_reporter FOREIGN KEY (reported_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_loss_reports_decider FOREIGN KEY (decided_by) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE password_resets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  otp_hash CHAR(64) NOT NULL,
  token_hash CHAR(64) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  verified_at DATETIME NULL,
  used_at DATETIME NULL,
  ip_address VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_password_resets_user (user_id, created_at),
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE borrowings
  ADD COLUMN notes VARCHAR(500) NULL AFTER purpose,
  ADD COLUMN requested_borrow_date DATE NULL,
  ADD COLUMN requested_due_date DATE NULL;
ALTER TABLE return_details ADD COLUMN evidence_path VARCHAR(255) NULL;
ALTER TABLE notifications MODIFY type ENUM('REGISTRATION','BORROWING','APPROVAL','RETURN','DUE_REMINDER','OVERDUE','LOSS') NOT NULL;
