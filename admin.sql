-- После upgrade.sql и promocodes.sql. Повторное выполнение сохраняет журнал.
CREATE TABLE IF NOT EXISTS admin_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actor VARCHAR(40) NOT NULL,
  event VARCHAR(60) NOT NULL,
  details VARCHAR(500) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
