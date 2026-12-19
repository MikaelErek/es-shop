CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login VARCHAR(40) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE orders
  ADD user_id INT UNSIGNED NULL,
  ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  MODIFY status ENUM('new','paid_demo','processing','shipped','done','cancelled','assembled') NOT NULL DEFAULT 'new';
