-- ==============================================================================
-- Migration 012: Reset Data Transaksi/Pelanggan & Sinkronisasi Menu/Voucher
-- Membersihkan data pelanggan, order, pembayaran, notifikasi, dan chat
-- untuk reset bersama, mereset promo menu, serta menyinkronkan 3 voucher aktif.
-- ==============================================================================

SET FOREIGN_KEY_CHECKS = 0;
DELETE FROM `chat_messages`;
DELETE FROM `chat_conversations`;
DELETE FROM `notifications`;
DELETE FROM `admin_notifications`;
DELETE FROM `payments`;
DELETE FROM `orders`;
DELETE FROM `subscriptions`;
DELETE FROM `customers`;
SET FOREIGN_KEY_CHECKS = 1;

-- Reset promo diskon menu (promo dipusatkan di voucher) dan kosongkan jadwal mingguan
UPDATE `meals`
SET `discount_percent` = 0,
    `schedule` = 'Belum Dijadwalkan';

-- Sinkronisasi 3 voucher default (Diskon Menu & Gratis Ongkir)
INSERT INTO `vouchers` (
  `id`, `code`, `title`, `discount_type`, `discount_value`, `max_discount`,
  `min_spend`, `category_tag`, `badge_text`, `is_active`, `quota`, `used_count`, `valid_until`
) VALUES
  ('vch-1', 'NUTRIHEMAT15', 'Diskon Rp15.000 Spesial Katering Sehat', 'nominal', 15000, NULL, 75000, 'Diskon Menu', 'HEMAT', 1, 100, 0, '2026-12-31'),
  ('vch-2', 'ONGKIRGRATIS', 'Gratis Ongkir Pengiriman Harian', 'free_shipping', 15000, 15000, 50000, 'Gratis Ongkir', 'GRATIS ONGKIR', 1, 100, 0, '2026-12-31'),
  ('vch-3', 'DIETSEHAT10', 'Diskon 10% Paket Diet Mingguan & Bulanan', 'percent', 10, 25000, 100000, 'Diskon Menu', 'POPULER', 1, 100, 0, '2026-12-31')
ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `discount_type` = VALUES(`discount_type`),
  `discount_value` = VALUES(`discount_value`),
  `max_discount` = VALUES(`max_discount`),
  `min_spend` = VALUES(`min_spend`),
  `category_tag` = VALUES(`category_tag`),
  `badge_text` = VALUES(`badge_text`),
  `is_active` = VALUES(`is_active`),
  `valid_until` = VALUES(`valid_until`);
