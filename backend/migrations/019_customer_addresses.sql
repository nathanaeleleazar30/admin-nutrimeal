-- Migration 019: Multi-Address Customer Table & Backfill from Customers + Orders

DROP TABLE IF EXISTS `customer_addresses`;

CREATE TABLE `customer_addresses` (
  `id` VARCHAR(60) NOT NULL PRIMARY KEY,
  `customer_id` VARCHAR(50) NOT NULL,
  `label` VARCHAR(80) NOT NULL DEFAULT 'Alamat Utama',
  `recipient_name` VARCHAR(100) NULL,
  `phone` VARCHAR(25) NULL,
  `address` TEXT NOT NULL,
  `detail` VARCHAR(255) NULL,
  `latitude` DECIMAL(10, 7) NULL,
  `longitude` DECIMAL(10, 7) NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_customer_addresses_customer_id` (`customer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1. Backfill alamat utama dari tabel customers
INSERT INTO `customer_addresses` (`id`, `customer_id`, `label`, `recipient_name`, `phone`, `address`, `is_default`)
SELECT
  CONCAT('addr-', `id`, '-main'),
  `id`,
  'Alamat Utama',
  `name`,
  `phone`,
  `address`,
  1
FROM `customers`
WHERE `address` IS NOT NULL
  AND TRIM(`address`) != ''
  AND TRIM(`address`) != 'Belum diisi'
  AND NOT EXISTS (
    SELECT 1 FROM `customer_addresses` ca
    WHERE ca.`customer_id` = `customers`.`id`
      AND LOWER(TRIM(ca.`address`)) = LOWER(TRIM(`customers`.`address`))
  );

-- 2. Backfill alamat lain yang pernah dipakai pada tabel orders (mis. alamat ke-2 saat checkout)
INSERT INTO `customer_addresses` (`id`, `customer_id`, `label`, `recipient_name`, `phone`, `address`, `detail`, `is_default`)
SELECT
  CONCAT('addr-', SUBSTRING(MD5(CONCAT(o.`customer_id`, '|', LOWER(TRIM(MIN(o.`customer_address`))))), 1, 16)),
  o.`customer_id`,
  'Alamat Tersimpan',
  MAX(o.`customer_name`),
  MAX(o.`customer_phone`),
  MIN(o.`customer_address`),
  MAX(o.`address_detail`),
  0
FROM `orders` o
INNER JOIN `customers` c ON c.`id` = o.`customer_id`
WHERE o.`customer_id` IS NOT NULL
  AND o.`customer_address` IS NOT NULL
  AND TRIM(o.`customer_address`) != ''
  AND TRIM(o.`customer_address`) != '-'
  AND NOT EXISTS (
    SELECT 1 FROM `customer_addresses` ca
    WHERE ca.`customer_id` = o.`customer_id`
      AND LOWER(TRIM(ca.`address`)) = LOWER(TRIM(o.`customer_address`))
  )
GROUP BY o.`customer_id`, LOWER(TRIM(o.`customer_address`));
