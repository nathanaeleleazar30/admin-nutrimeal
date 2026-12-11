-- Migration 021: Add 'chat' to admin_notifications type ENUM
ALTER TABLE `admin_notifications`
  MODIFY COLUMN `type` ENUM('order', 'menu', 'voucher', 'package', 'customer', 'chat', 'system') NOT NULL DEFAULT 'system';
