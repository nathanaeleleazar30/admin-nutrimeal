-- Migration 016: Sync default FAQs with updated checkout & delivery schedule (WIB)
INSERT INTO `faqs` (`id`, `category`, `question`, `answer`, `is_active`) VALUES
  (
    'faq-1',
    'Pengiriman',
    'Kapan batas waktu pemesanan (checkout) dan jam pengantaran katering?',
    'Batas waktu checkout menu Makan Siang adalah pukul 00:00 - 11:00 WIB dengan jadwal pengantaran pukul 12:00 - 13:00 WIB. Untuk menu Makan Malam, batas waktu checkout adalah pukul 13:00 - 17:00 WIB dengan jadwal pengantaran pukul 18:00 - 19:00 WIB.',
    1
  ),
  (
    'faq-2',
    'Pembayaran',
    'Metode pembayaran apa saja yang tersedia di NutriMeal?',
    'Anda dapat melakukan pembayaran dengan QRIS Dinamis (otomatis terverifikasi) maupun COD untuk pesanan tertentu.',
    1
  ),
  (
    'faq-3',
    'Langganan',
    'Bagaimana cara kerja paket langganan mingguan dan bulanan?',
    'Paket langganan mencakup pengantaran rutin sesuai jadwal makan siang dan/atau makan malam pada hari operasional Senin - Jumat.',
    1
  )
ON DUPLICATE KEY UPDATE
  `category` = VALUES(`category`),
  `question` = VALUES(`question`),
  `answer` = VALUES(`answer`),
  `is_active` = VALUES(`is_active`);
