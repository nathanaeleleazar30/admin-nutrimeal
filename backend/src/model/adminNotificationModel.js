const pool = require('../lib/db');

const adminNotificationModel = {
  async create({ type = 'system', title, body, route = '/' } = {}) {
    if (!title || !body) return null;
    try {
      const sql = `
        INSERT INTO admin_notifications (type, title, body, route, is_read, created_at)
        VALUES (?, ?, ?, ?, 0, NOW())
      `;
      const [result] = await pool.query(sql, [type, title, body, route]);
      return {
        id: result.insertId,
        type,
        title,
        body,
        route,
        is_read: false,
      };
    } catch (err) {
      // Jangan sampai gagal mencatat log notifikasi admin mengganggu proses utama
      console.warn('⚠️ [AdminNotification] Gagal mencatat notifikasi:', err.message);
      return null;
    }
  },

  async getRecent(limit = 20) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 50));
    const [rows] = await pool.query(
      `SELECT id, type, title, body, route, is_read, created_at
       FROM admin_notifications
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      [safeLimit]
    );
    const [countRows] = await pool.query(
      'SELECT COUNT(*) AS unread_count FROM admin_notifications WHERE is_read = 0'
    );

    return {
      items: (rows || []).map((r) => ({
        ...r,
        is_read: Boolean(r.is_read),
      })),
      unreadCount: Number(countRows[0]?.unread_count || 0),
    };
  },

  async markAsRead(id) {
    const [result] = await pool.query(
      'UPDATE admin_notifications SET is_read = 1 WHERE id = ?',
      [id]
    );
    return result.affectedRows > 0;
  },

  async markAllAsRead() {
    const [result] = await pool.query(
      'UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0'
    );
    return result.affectedRows;
  },

  async deleteById(id) {
    const [result] = await pool.query(
      'DELETE FROM admin_notifications WHERE id = ?',
      [id]
    );
    return result.affectedRows > 0;
  },
};

module.exports = adminNotificationModel;
