const orderModel = require('../model/orderModel');
const adminNotificationModel = require('../model/adminNotificationModel');
const { getCheckoutSlotsStatus, validateCheckoutWindow } = require('../lib/checkoutSchedule');

async function notifyOrderStatusChange(order, previousStatus) {
  if (!order || !order.status || order.status === previousStatus) return;
  if (!['Dikirim', 'Selesai'].includes(order.status)) return;

  try {
    let targetCustomerId = order.customer_id || null;
    if (!targetCustomerId && order.customer_phone) {
      const customerModel = require('../model/customerModel');
      const matchedCust = await customerModel.findByPhone(order.customer_phone);
      if (matchedCust) targetCustomerId = matchedCust.id;
    }
    if (!targetCustomerId) return;

    const orderCode =
      order.order_code ||
      (String(order.id || '').startsWith('#') ? String(order.id) : `#${order.id}`);

    const isCompleted = order.status === 'Selesai';
    const title = isCompleted
      ? `Pesanan Telah Sampai (${orderCode})`
      : `Pesanan Sedang Dikirim (${orderCode})`;
    const body = isCompleted
      ? 'Pesanan Anda sudah sampai di tujuan. Selamat menikmati hidangan sehat NutriMeal!'
      : 'Pesanan Anda sedang dalam perjalanan bersama kurir NutriMeal. Mohon ditunggu ya!';

    const notificationService = require('../lib/notificationService');
    await notificationService.sendToCustomer({
      customerId: targetCustomerId,
      type: 'pesanan',
      orderId: orderCode,
      title,
      body,
      route: '/riwayat-pesanan',
      data: {
        type: 'pesanan',
        order_id: orderCode,
        status: order.status,
        route: '/riwayat-pesanan',
      },
    });
  } catch (_) {}
}

const orderController = {
  // GET /api/orders/checkout-slots
  async getCheckoutSlots(req, res) {
    return res.status(200).json({
      success: true,
      data: getCheckoutSlotsStatus(),
    });
  },

  // GET /api/orders
  async getAll(req, res, next) {
    try {
      const { status, batch, day, search, customer_id, customerId } = req.query;
      const finalCustomerId = customer_id || customerId;
      const orders = await orderModel.getAll({
        status,
        batch,
        day,
        search,
        customer_id: finalCustomerId,
      });
      res.status(200).json({
        success: true,
        data: orders,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/orders/:id
  async getById(req, res, next) {
    try {
      const { id } = req.params;
      const order = await orderModel.getById(id);
      if (!order) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        data: order,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/orders
  async create(req, res, next) {
    try {
      const { customer_name, customer_phone, customer_address, package_name, total_price } = req.body;
      if (!customer_name || !customer_phone || !customer_address || !package_name || !total_price) {
        return res.status(400).json({
          success: false,
          message: 'Field customer_name, customer_phone, customer_address, package_name, dan total_price wajib diisi',
        });
      }

      const { verifyJwt } = require('../lib/jwt');
      const { extractBearerToken, ADMIN_ROLES } = require('../middleware/authMiddleware');
      const token = extractBearerToken(req);
      let authPayload = null;
      if (token) {
        try {
          authPayload = verifyJwt(token);
        } catch (_err) {
          authPayload = null;
        }
      }
      const isAdmin = Boolean(authPayload && ADMIN_ROLES.has(authPayload.role));
      const requestedPaymentStatus = req.body.payment_status;

      if (requestedPaymentStatus === 'Lunas' && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Status Lunas hanya dapat ditetapkan melalui pembayaran QRIS terverifikasi atau oleh admin',
        });
      }

      const safeBody = { ...req.body };
      if (!isAdmin) {
        const rawMethod = String(req.body.payment_method || 'QRIS').trim().toUpperCase();
        if (rawMethod !== 'QRIS') {
          return res.status(400).json({
            success: false,
            message: 'Metode pembayaran hanya mendukung QRIS.',
          });
        }

        if (!req.body.package_id) {
          try {
            let itemsToValidate = req.body.items;
            if (Array.isArray(req.body.items) && req.body.items.length > 0) {
              const mealModel = require('../model/mealModel');
              const hydrated = [];
              for (const rawItem of req.body.items) {
                if (rawItem && rawItem.meal_id) {
                  const dbMeal = await mealModel.getById(String(rawItem.meal_id));
                  if (dbMeal) hydrated.push(dbMeal);
                } else if (rawItem) {
                  hydrated.push(rawItem);
                }
              }
              if (hydrated.length > 0) itemsToValidate = hydrated;
            }
            safeBody.delivery_batch = validateCheckoutWindow({
              deliveryBatch: req.body.delivery_batch,
              deliverySchedule: req.body.delivery_schedule,
              items: itemsToValidate,
            });
          } catch (windowErr) {
            return res.status(windowErr.statusCode || 400).json({
              success: false,
              error_code: windowErr.errorCode || 'CHECKOUT_WINDOW_CLOSED',
              message: windowErr.message,
              ...(windowErr.availability ? { availability: windowErr.availability } : {}),
            });
          }
        }
        safeBody.payment_method = 'QRIS';
        safeBody.payment_status = 'Menunggu Pembayaran';
        safeBody.status = 'Menunggu Pembayaran';
      } else {
        safeBody.payment_method = 'QRIS';
        safeBody.payment_status =
          requestedPaymentStatus === 'Lunas' ? 'Lunas' : 'Menunggu Pembayaran';
        safeBody.status =
          req.body.status ||
          (safeBody.payment_status === 'Lunas' ? 'Diterima' : 'Menunggu Pembayaran');
      }

      const newOrder = await orderModel.create(safeBody);

      await adminNotificationModel.create({
        type: 'order',
        title: `Pesanan Baru #${newOrder.id}`,
        body: `${newOrder.customer_name} - ${newOrder.package_name}`,
        route: '/admin/orders',
      });

      // Otomatis buat notifikasi in-app & push FCM hanya untuk pesanan yang sudah dibayar (Lunas)
      if (newOrder.payment_status === 'Lunas') {
        try {
          let targetCustomerId = req.body.customer_id || req.body.customerId || null;
          if (!targetCustomerId && newOrder.customer_phone) {
            const customerModel = require('../model/customerModel');
            const matchedCust = await customerModel.findByPhone(newOrder.customer_phone);
            if (matchedCust) targetCustomerId = matchedCust.id;
          }
          if (targetCustomerId) {
            const notificationService = require('../lib/notificationService');
            await notificationService.sendToCustomer({
              customerId: targetCustomerId,
              title: `Pesanan Telah Diterima (#${newOrder.id})`,
              body: `Terima kasih sudah memesan ${newOrder.package_name || 'menu sehat'} di NutriMeal! Pesanan Anda sebesar Rp ${Number(newOrder.total_price).toLocaleString('id-ID')} telah kami terima dan segera diproses oleh dapur.`,
              type: 'pesanan',
              route: '/notifikasi',
            });
          }
        } catch (_) {}
      }

      res.status(201).json({
        success: true,
        message: 'Pesanan berhasil dibuat',
        data: newOrder,
      });
    } catch (error) {
      next(error);
    }
  },

  // PATCH /api/orders/:id/status
  async updateStatus(req, res, next) {
    try {
      const { id } = req.params;
      const { status } = req.body;
      if (!status) {
        return res.status(400).json({
          success: false,
          message: 'Status pesanan wajib diisi',
        });
      }

      const existing = await orderModel.getById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }

      const updated = await orderModel.updateStatus(id, status);
      if (!updated) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }

      await notifyOrderStatusChange(updated, existing.status);

      res.status(200).json({
        success: true,
        message: `Status pesanan berhasil diubah menjadi ${status}`,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  // PUT /api/orders/:id
  async update(req, res, next) {
    try {
      const { id } = req.params;
      if (req.body.payment_status === 'Lunas') {
        const { verifyJwt } = require('../lib/jwt');
        const { extractBearerToken, ADMIN_ROLES } = require('../middleware/authMiddleware');
        const token = extractBearerToken(req);
        let authPayload = null;
        if (token) {
          try {
            authPayload = verifyJwt(token);
          } catch (_err) {
            authPayload = null;
          }
        }
        if (!authPayload || !ADMIN_ROLES.has(authPayload.role)) {
          return res.status(403).json({
            success: false,
            message: 'Status Lunas hanya dapat ditetapkan melalui pembayaran QRIS terverifikasi atau oleh admin',
          });
        }
      }
      const existing = await orderModel.getById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }

      const updated = await orderModel.update(id, req.body);
      if (!updated) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }

      await notifyOrderStatusChange(updated, existing.status);

      res.status(200).json({
        success: true,
        message: 'Data pesanan berhasil diperbarui',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  },

  // DELETE /api/orders/:id
  async delete(req, res, next) {
    try {
      const { id } = req.params;
      const deleted = await orderModel.delete(id);
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: `Pesanan dengan ID ${id} tidak ditemukan`,
        });
      }
      res.status(200).json({
        success: true,
        message: 'Pesanan berhasil dihapus',
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = orderController;

