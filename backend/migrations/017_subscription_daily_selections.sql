-- Migration 017: Subscription Daily Meal Selections & Package/Subscription Quota Columns

-- 1. Kolom tambahan pada tabel packages (dipisah per statement agar kompatibel dengan TiDB Cloud)
ALTER TABLE `packages` ADD COLUMN `total_days` INT NOT NULL DEFAULT 7 AFTER `portions`;
ALTER TABLE `packages` ADD COLUMN `total_portions` INT NOT NULL DEFAULT 10 AFTER `total_days`;
ALTER TABLE `packages` ADD COLUMN `meal_slot` ENUM('Siang & Malam', 'Makan Siang', 'Makan Malam', 'Full Day (3x)') NOT NULL DEFAULT 'Siang & Malam' AFTER `total_portions`;
ALTER TABLE `packages` ADD COLUMN `subscriber_count` INT NOT NULL DEFAULT 0 AFTER `sales_count`;
ALTER TABLE `packages` ADD COLUMN `is_popular` TINYINT(1) NOT NULL DEFAULT 0 AFTER `subscriber_count`;

-- Backfill nilai default yang masuk akal untuk paket yang sudah ada
UPDATE `packages`
SET
  `total_days` = CASE
    WHEN `type` = 'Harian' THEN 1
    WHEN `type` = 'Bulanan' THEN 30
    WHEN LOWER(`name`) LIKE '%5 hari%' THEN 5
    ELSE 7
  END,
  `total_portions` = CASE
    WHEN `id` = 'pkg-popular' THEN 60
    WHEN `id` = 'pkg-3' THEN 20
    WHEN `id` = 'pkg-1' THEN 10
    WHEN `type` = 'Bulanan' THEN 60
    WHEN `type` = 'Harian' THEN 2
    ELSE 10
  END,
  `meal_slot` = CASE
    WHEN LOWER(`portions`) LIKE '%makan siang%' AND LOWER(`portions`) NOT LIKE '%malam%' THEN 'Makan Siang'
    WHEN LOWER(`portions`) LIKE '%makan malam%' AND LOWER(`portions`) NOT LIKE '%siang%' THEN 'Makan Malam'
    WHEN LOWER(`portions`) LIKE '%full day%' OR LOWER(`portions`) LIKE '%3x%' THEN 'Full Day (3x)'
    ELSE 'Siang & Malam'
  END;

-- 2. Kolom tambahan pada tabel subscriptions (dipisah per statement agar kompatibel dengan TiDB Cloud)
ALTER TABLE `subscriptions` ADD COLUMN `package_id` VARCHAR(50) NULL AFTER `customer_phone`;
ALTER TABLE `subscriptions` ADD COLUMN `total_portions` INT NOT NULL DEFAULT 10 AFTER `total_days`;
ALTER TABLE `subscriptions` ADD COLUMN `remaining_portions` INT NOT NULL DEFAULT 10 AFTER `total_portions`;

UPDATE `subscriptions`
SET
  `total_portions` = CASE
    WHEN `meal_slot` = 'Siang & Malam' THEN GREATEST(1, `total_days` * 2)
    WHEN `meal_slot` = 'Full Day (3x)' THEN GREATEST(1, `total_days` * 3)
    ELSE GREATEST(1, `total_days`)
  END,
  `remaining_portions` = CASE
    WHEN `meal_slot` = 'Siang & Malam' THEN GREATEST(0, `days_remaining` * 2)
    WHEN `meal_slot` = 'Full Day (3x)' THEN GREATEST(0, `days_remaining` * 3)
    ELSE GREATEST(0, `days_remaining`)
  END;

-- 3. Tabel baru subscription_daily_selections
CREATE TABLE IF NOT EXISTS `subscription_daily_selections` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `subscription_id` VARCHAR(50) NOT NULL,
  `customer_id` VARCHAR(50) NOT NULL,
  `delivery_date` DATE NOT NULL,
  `delivery_batch` ENUM('Pagi/Siang', 'Sore/Malam') NOT NULL,
  `meal_id` VARCHAR(50) NOT NULL,
  `selection_source` ENUM('customer', 'auto_best_seller', 'single_schedule') NOT NULL DEFAULT 'customer',
  `delivery_status` ENUM('Menunggu Cutoff', 'Siap Disiapkan', 'Dalam Pengiriman', 'Terkirim', 'Dijeda') NOT NULL DEFAULT 'Menunggu Cutoff',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_sub_date_batch` (`subscription_id`, `delivery_date`, `delivery_batch`),
  INDEX `idx_sds_date_batch` (`delivery_date`, `delivery_batch`),
  INDEX `idx_sds_customer` (`customer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
