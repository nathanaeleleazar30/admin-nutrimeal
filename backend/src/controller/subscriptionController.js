const subscriptionModel = require('../model/subscriptionModel');
const subscriptionDailyModel = require('../model/subscriptionDailyModel');

const subscriptionController = {
  // GET /api/subscriptions/daily-queue?date=YYYY-MM-DD&batch=...
  async getDailyQueue(req, res, next) {
    try {
      const { date, batch } = req.query;
      const queue = await subscriptionDailyModel.getDailyQueue({
        dateYmd: date,
        batch: batch || 'Semua',
      });
      res.status(200).json({
        success: true,
        data: queue,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/subscriptions/daily-queue/lock-session
  async lockSession(req, res, next) {
    try {
      const { date, batch } = req.body || {};
      const result = await subscriptionDailyModel.lockSessionAndAssignBestSeller({
        dateYmd: date,
        batch: batch || 'Semua',
      });
      res.status(200).json({
        success: true,
        message: 'Sesi dikunci dan menu Best Seller otomatis diterapkan pada langganan yang belum memilih.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/subscriptions/daily-queue/:selectionId/status
  async updateDeliveryStatus(req, res, next) {
    try {
      const { selectionId } = req.params;
      const { delivery_status } = req.body || {};
      if (!delivery_status) {
        return res.status(400).json({
          success: false,
          message: 'Field delivery_status wajib diisi.',
        });
      }
      const updated = await subscriptionDailyModel.updateDeliveryStatus(selectionId, delivery_status);
      res.status(200).json({
        success: true,
        message: `Status pengiriman berhasil diubah menjadi ${delivery_status}.`,
        data: updated,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      next(error);
    }
  },

  // GET /api/subscriptions/:id/daily-selections?date=YYYY-MM-DD
  async getDailySelections(req, res, next) {
    try {
      const { id } = req.params;
      const { date } = req.query;
      const result = await subscriptionDailyModel.getDailySelectionsForSubscription(id, date);
      if (!result) {
        return res.status(404).json({
          success: false,
          message: `Data langganan dengan ID ${id} tidak ditemukan.`,
        });
      }
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/subscriptions/:id/select-meal
  async selectMeal(req, res, next) {
    try {
      const { id } = req.params;
      const { date, delivery_batch, meal_id } = req.body || {};
      if (!delivery_batch || !meal_id) {
        return res.status(400).json({
          success: false,
          message: 'Field delivery_batch dan meal_id wajib diisi.',
        });
      }
      const result = await subscriptionDailyModel.selectMealForDate({
        subscriptionId: id,
        dateYmd: date,
        deliveryBatch: delivery_batch,
        mealId: meal_id,
      });
      res.status(200).json({
        success: true,
        message: 'Pilihan menu harian berhasil disimpan.',
        data: result,
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      next(error);
    }
  },

  // GET /api/subscriptions/:id/history
  async getHistory(req, res, next) {
    try {
      const { id } = req.params;
      const result = await subscriptionDailyModel.getSubscriptionHistory(id);
      if (!result) {
        return res.status(404).json({
          success: false,
          message: `Data langganan dengan ID ${id} tidak ditemukan.`,
        });
      }
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/subscriptions
  async getAll(req, res, next) {
    try {
      const hasCustomerIdFilter =
        req.query.customer_id !== undefined || req.query.customerId !== undefined;
      const rawCustomerId =
        req.query.customer_id !== undefined ? req.query.customer_id : req.query.customerId;
      const customerId =
        rawCustomerId !== undefined && rawCustomerId !== null ? String(rawCustomerId).trim() : '';

      if (hasCustomerIdFilter && !customerId) {
        return res.status(200).json({
          success: true,
          data: [],
        });
      }

      const customerName = req.query.customer_name ? String(req.query.customer_name).trim() : undefined;
      const subs = await subscriptionModel.getAll({
        customerId: customerId || undefined,
        customerName,
        hasCustomerIdFilter,
      });
      res.status(200).json({
        success: true,
        data: subs,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/subscriptions/:id
  async getById(req, res, next) {
    try {
      const { id } = req.params;
      const sub = await subscriptionModel.getById(id);
      if (!sub) {
        return res.status(404).json({
          success: false,
          message: `Data langganan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        data: sub,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/subscriptions
  async create(req, res, next) {
    try {
      const { customer_id, customer_name, package_name, start_date, end_date } = req.body;
      if (!customer_id || !customer_name || !package_name || !start_date || !end_date) {
        return res.status(400).json({
          success: false,
          message: 'Field customer_id, customer_name, package_name, start_date, dan end_date wajib diisi',
        });
      }

      const newSub = await subscriptionModel.create(req.body);
      res.status(201).json({
        success: true,
        message: 'Langganan berhasil didaftarkan',
        data: newSub,
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/subscriptions/:id/status
  async updateStatus(req, res, next) {
    try {
      const { id } = req.params;
      const { status, pause_reason } = req.body || {};
      const validStatuses = ['Aktif', 'Dijeda', 'Selesai'];
      if (!status && pause_reason === undefined) {
        return res.status(400).json({
          success: false,
          message: 'Field status atau pause_reason wajib disertakan',
        });
      }
      if (status && !validStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Status harus bernilai Aktif, Dijeda, atau Selesai',
        });
      }

      const updated = await subscriptionModel.updateStatus(id, status, pause_reason);
      if (!updated) {
        return res.status(404).json({
          success: false,
          message: `Data langganan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Status langganan berhasil diperbarui',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  // DELETE /api/subscriptions/:id
  async delete(req, res, next) {
    try {
      const { id } = req.params;
      const deleted = await subscriptionModel.delete(id);
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: `Data langganan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Data langganan berhasil dihapus',
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = subscriptionController;
