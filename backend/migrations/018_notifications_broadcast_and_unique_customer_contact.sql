-- Migration 018: Nullable customer_id on notifications (broadcast) & UNIQUE phone on customers

-- 1. Izinkan customer_id NULL pada tabel notifications untuk notifikasi broadcast promo
ALTER TABLE `notifications`
  MODIFY COLUMN `customer_id` VARCHAR(50) NULL;

-- 2. Jadikan kolom phone nullable agar akun tanpa nomor WA (mis. Google Sign-In) tidak bentrok di UNIQUE INDEX
ALTER TABLE `customers`
  MODIFY COLUMN `phone` VARCHAR(25) NULL DEFAULT NULL;

-- 3. Normalisasi format nomor telepon yang sudah ada menjadi awalan 08... (atau NULL jika kosong)
UPDATE `customers`
SET `phone` = NULL
WHERE `phone` IS NULL OR TRIM(`phone`) = '';

UPDATE `customers`
SET `phone` = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(`phone`), ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')
WHERE `phone` IS NOT NULL;

UPDATE `customers`
SET `phone` = CONCAT('0', SUBSTRING(`phone`, 3))
WHERE `phone` LIKE '62%';

UPDATE `customers`
SET `phone` = CONCAT('0', `phone`)
WHERE `phone` LIKE '8%';

-- 4. Bersihkan duplikasi phone yang terlanjur ada sebelum menambahkan UNIQUE INDEX (pertahankan baris pertama)
UPDATE `customers` c1
INNER JOIN `customers` c2
  ON c1.`phone` = c2.`phone`
  AND c1.`id` > c2.`id`
SET c1.`phone` = NULL
WHERE c1.`phone` IS NOT NULL;

-- 5. Tambahkan UNIQUE INDEX pada phone (email sudah memiliki UNIQUE INDEX)
ALTER TABLE `customers`
  ADD UNIQUE INDEX `uq_customers_phone` (`phone`);
