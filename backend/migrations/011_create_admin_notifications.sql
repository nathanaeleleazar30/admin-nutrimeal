CREATE TABLE IF NOT EXISTS `admin_notifications` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `type` ENUM('order', 'menu', 'voucher', 'package', 'customer', 'system') NOT NULL DEFAULT 'system',
  `title` VARCHAR(160) NOT NULL,
  `body` VARCHAR(300) NOT NULL,
  `route` VARCHAR(100) NOT NULL DEFAULT '/',
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
