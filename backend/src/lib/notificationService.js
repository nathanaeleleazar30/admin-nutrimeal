const path = require('node:path');
const fs = require('node:fs');
const pool = require('./db');

let firebaseMessaging = null;
let isFirebaseReady = false;

// Inisialisasi Firebase Admin secara aman (tidak akan crash jika credentials belum diisi)
function parseServiceAccountFromEnv(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith('{')
      ? JSON.parse(trimmed)
      : JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
    if (parsed && parsed.private_key && parsed.client_email) {
      parsed.private_key = String(parsed.private_key).replace(/\\n/g, '\n');
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

try {
  const { initializeApp, getApps, cert } = require('firebase-admin/app');
  const { getMessaging } = require('firebase-admin/messaging');
  const serviceAccountPath = process.env.FIREBASE_CREDENTIALS_PATH || path.join(__dirname, '..', '..', 'serviceAccountKey.json');
  const envServiceAccount =
    parseServiceAccountFromEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    parseServiceAccountFromEnv(process.env.FIREBASE_CONFIG);

  if (envServiceAccount) {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp({ credential: cert(envServiceAccount) });
    firebaseMessaging = getMessaging(app);
    isFirebaseReady = true;
    console.log('✅ [Firebase Admin] Diinisialisasi dari FIREBASE_SERVICE_ACCOUNT_JSON / FIREBASE_CONFIG.');
  } else if (fs.existsSync(serviceAccountPath)) {
    const serviceAccount = require(serviceAccountPath);
    const app = getApps().length > 0 ? getApps()[0] : initializeApp({ credential: cert(serviceAccount) });
    firebaseMessaging = getMessaging(app);
    isFirebaseReady = true;
    console.log('✅ [Firebase Admin] Berhasil diinisialisasi dengan Service Account Key.');
  } else if (process.env.FIREBASE_CONFIG) {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp();
    firebaseMessaging = getMessaging(app);
    isFirebaseReady = true;
    console.log('✅ [Firebase Admin] Diinisialisasi dari Environment Variables.');
  } else {
    console.log('ℹ️ [Firebase Admin] serviceAccountKey.json / FIREBASE_SERVICE_ACCOUNT_JSON belum ditemukan. Push notification ke FCM akan di-mock dan tetap dicatat di tabel MySQL.');
  }
} catch (err) {
  console.log(`ℹ️ [Firebase Admin] Status: ${err.message}. Backend tetap berjalan normal.`);
}

const notificationService = {
  /**
   * Status ketersediaan Firebase Admin di backend
   */
  isReady() {
    return isFirebaseReady;
  },

  /**
   * Kirim push notification ke pelanggan spesifik dan simpan riwayat di database
   */
  async sendToCustomer({
    customerId,
    title,
    body,
    route = '/notifikasi',
    type = 'pesanan',
    orderId = null,
    data = {},
  }) {
    if (!customerId || !title || !body) {
      throw new Error('customerId, title, dan body wajib diisi.');
    }

    // 1. Simpan riwayat notifikasi ke tabel notifications di MySQL
    let insertedId = null;
    try {
      const insertSql = `
        INSERT INTO notifications (customer_id, title, body, type, route, order_id, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, FALSE, NOW())
      `;
      const [res] = await pool.query(insertSql, [
        customerId,
        title,
        body,
        type,
        route,
        orderId || null,
      ]);
      insertedId = res.insertId;
    } catch (dbErr) {
      if (dbErr && dbErr.code === 'ER_BAD_FIELD_ERROR') {
        try {
          const fallbackSql = `
            INSERT INTO notifications (customer_id, title, body, type, route, is_read, created_at)
            VALUES (?, ?, ?, ?, ?, FALSE, NOW())
          `;
          const [res] = await pool.query(fallbackSql, [customerId, title, body, type, route]);
          insertedId = res.insertId;
        } catch (fallbackErr) {
          console.error('⚠️ [NotificationService] Gagal simpan ke DB notifications:', fallbackErr.message);
        }
      } else {
        console.error('⚠️ [NotificationService] Gagal simpan ke DB notifications:', dbErr.message);
      }
    }

    // 2. Ambil token FCM pelanggan dari database
    let fcmToken = null;
    try {
      const [rows] = await pool.query('SELECT fcm_token FROM customers WHERE id = ? LIMIT 1', [customerId]);
      fcmToken = rows[0]?.fcm_token;
    } catch (tokenErr) {
      console.error('⚠️ [NotificationService] Gagal ambil fcm_token customer:', tokenErr.message);
    }

    // 3. Kirim ke Firebase Cloud Messaging jika token dan admin tersedia
    let pushSent = false;
    if (fcmToken && isFirebaseReady && firebaseMessaging) {
      try {
        const message = {
          token: fcmToken,
          notification: {
            title,
            body,
          },
          data: {
            route: String(route),
            type: String(type),
            customerId: String(customerId),
            ...(orderId ? { order_id: String(orderId) } : {}),
            ...Object.fromEntries(
              Object.entries(data || {})
                .filter(([, v]) => v !== undefined && v !== null)
                .map(([k, v]) => [k, String(v)])
            ),
          },
          android: {
            priority: 'high',
            notification: {
              channelId: 'high_importance_channel',
              sound: 'default',
            },
          },
        };

        const response = await firebaseMessaging.send(message);
        console.log(`🚀 [NotificationService] Push notification terkirim ke customer ${customerId}:`, response);
        pushSent = true;
      } catch (fcmErr) {
        console.error('❌ [NotificationService] Gagal kirim pesan FCM:', fcmErr.message);
      }
    } else {
      console.log(`🔔 [NotificationService (Lokal/Mock)] Pesan dicatat untuk Customer ${customerId}: "${title}" - "${body}" (FCM Ready: ${isFirebaseReady}, Token: ${fcmToken ? 'Ada' : 'Belum Ada'})`);
    }

    return {
      success: true,
      notificationId: insertedId,
      pushSent,
      hasToken: Boolean(fcmToken),
    };
  },

  /**
   * Broadcast notifikasi ke seluruh pelanggan
   */
  async broadcast({ title, body, route = '/notifikasi', type = 'promo' }) {
    try {
      const [customers] = await pool.query('SELECT id, fcm_token FROM customers');
      const results = [];

      for (const c of customers) {
        const res = await this.sendToCustomer({
          customerId: c.id,
          title,
          body,
          route,
          type,
        });
        results.push(res);
      }

      return {
        success: true,
        totalTargeted: customers.length,
        results,
      };
    } catch (err) {
      console.error('❌ [NotificationService] Gagal broadcast notifikasi:', err.message);
      throw err;
    }
  },
};

module.exports = notificationService;
