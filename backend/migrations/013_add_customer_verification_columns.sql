-- Migration 013: Add is_verified column to customers
ALTER TABLE `customers`
  ADD COLUMN `is_verified` TINYINT(1) NOT NULL DEFAULT 0 AFTER `email`;

-- Tandai akun yang tertaut Google Sign-In sebagai terverifikasi
UPDATE `customers`
SET `is_verified` = 1
WHERE `google_id` IS NOT NULL AND `google_id` <> '';
