const notificationModel = require('../model/notificationModel');
const adminNotificationModel = require('../model/adminNotificationModel');
const notificationService = require('../lib/notificationService');

const notificationController = {
  // GET /api/notifications/admin
  async getAdminNotifications(req, res, next) {
    try {
      const limit = Number(req.query.limit || 20);
      const result = await adminNotificationModel.getRecent(limit);
      res.status(200).json({
        success: true,
        data: result.items,
        unreadCount: result.unreadCount,
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/notifications/admin/:id/read
  async markAdminAsRead(req, res, next) {
    try {
      const { id } = req.params;
      const ok = await adminNotificationModel.markAsRead(id);
      if (!ok) {
        return res.status(404).json({
          success: false,
          message: `Notifikasi admin dengan ID ${id} tidak ditemukan.`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Notifikasi admin ditandai dibaca.',
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/notifications/admin/read-all
  async markAllAdminAsRead(req, res, next) {
    try {
      const count = await adminNotificationModel.markAllAsRead();
      res.status(200).json({
        success: true,
        message: `${count} notifikasi admin ditandai dibaca.`,
      });
    } catch (error) {
      next(error);
    }
  },

  // DELETE /api/notifications/admin/:id
  async deleteAdminNotification(req, res, next) {
    try {
      const { id } = req.params;
      const ok = await adminNotificationModel.deleteById(id);
      if (!ok) {
        return res.status(404).json({
          success: false,
          message: `Notifikasi admin dengan ID ${id} tidak ditemukan.`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Notifikasi admin berhasil dihapus.',
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/notifications?customerId=...
  async getByCustomer(req, res, next) {
    try {
      const customerId = req.query.customerId || req.query.userId || req.query.customer_id;
      if (!customerId) {
        return res.status(400).json({
          success: false,
          message: 'Query parameter customerId wajib disertakan.',
        });
      }

      const notifications = await notificationModel.getByCustomerId(customerId);
      const unreadCount = await notificationModel.getUnreadCount(customerId);

      res.status(200).json({
        success: true,
        data: notifications,
        unreadCount,
        firebaseReady: notificationService.isReady(),
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/notifications/:id/read
  async markAsRead(req, res, next) {
    try {
      const { id } = req.params;
      const body = req.body || {};
      const customerId = body.customerId || body.customer_id || req.query?.customerId || req.query?.customer_id;
      const success = await notificationModel.markAsRead(id, customerId);

      if (!success) {
        return res.status(404).json({
          success: false,
          message: `Notifikasi dengan ID ${id} tidak ditemukan.`,
        });
      }

      res.status(200).json({
        success: true,
        message: 'Notifikasi berhasil ditandai sebagai dibaca.',
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/notifications/read-all
  async markAllAsRead(req, res, next) {
    try {
      const body = req.body || {};
      const customerId = body.customerId || body.customer_id || req.query?.customerId || req.query?.customer_id;
      if (!customerId) {
        return res.status(400).json({
          success: false,
          message: 'customerId wajib disertakan dalam body.',
        });
      }

      const totalUpdated = await notificationModel.markAllAsRead(customerId);
      res.status(200).json({
        success: true,
        message: `${totalUpdated} notifikasi berhasil ditandai sebagai dibaca.`,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/notifications/send (Kirim notifikasi manual / dari admin panel)
  async sendManual(req, res, next) {
    try {
      const { customerId, title, body, route, type, isBroadcast } = req.body;

      if (!title || !body) {
        return res.status(400).json({
          success: false,
          message: 'title dan body wajib diisi.',
        });
      }

      if (isBroadcast) {
        const result = await notificationService.broadcast({ title, body, route, type });
        return res.status(200).json({
          success: true,
          message: 'Notifikasi berhasil dibroadcast ke seluruh pelanggan.',
          data: result,
        });
      }

      if (!customerId) {
        return res.status(400).json({
          success: false,
          message: 'customerId wajib diisi jika bukan broadcast.',
        });
      }

      const result = await notificationService.sendToCustomer({
        customerId,
        title,
        body,
        route,
        type,
      });

      res.status(200).json({
        success: true,
        message: 'Notifikasi berhasil diproses.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = notificationController;
