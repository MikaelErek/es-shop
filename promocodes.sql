-- MariaDB / XAMPP. Выполнить после schema.sql в базе магазина.
CREATE TABLE IF NOT EXISTS promo_codes (
  code VARCHAR(40) PRIMARY KEY,
  min_qty INT UNSIGNED NOT NULL DEFAULT 1 CHECK (min_qty >= 1),
  discount_percent TINYINT UNSIGNED NOT NULL CHECK (discount_percent BETWEEN 1 AND 100),
  active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS promo_code VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0;

-- Для включения примера установите active = 1 в phpMyAdmin.
INSERT INTO promo_codes (code, min_qty, discount_percent, active)
VALUES ('START10', 3, 10, 0),
       ('POLITEH', 1, 100, 1)
ON DUPLICATE KEY UPDATE code = code;
