-- Migration 020: Add order_id column to notifications table
ALTER TABLE `notifications`
  ADD COLUMN `order_id` VARCHAR(50) NULL AFTER `route`,
  ADD INDEX `idx_notifications_order_id` (`order_id`);
