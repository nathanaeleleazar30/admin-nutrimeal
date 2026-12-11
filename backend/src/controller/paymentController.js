const defaultPaymentModel = require('../model/paymentModel');

function createPaymentController({ model = defaultPaymentModel } = {}) {
  return {
  // POST /api/payments/quote
  async quote(req, res, next) {
    try {
      const result = await model.calculateQuote({
        items: req.body?.items,
        package_id: req.body?.package_id,
        voucher_code: req.body?.voucher_code,
        voucher_codes: req.body?.voucher_codes,
        latitude: req.body?.latitude,
        longitude: req.body?.longitude,
        distance_km: req.body?.distance_km,
        shipping_fee: req.body?.shipping_fee,
        customer_id: req.customerId || req.body?.customer_id,
        customer_address: req.body?.customer_address,
      });

      return res.status(200).json({
        success: true,
        data: {
          is_subscription: result.isSubscription,
          package_name: result.package_name,
          package_detail: result.package_detail,
          subtotal: result.subtotal,
          tax: result.tax,
          shipping_fee: result.shipping_fee,
          distance_km: result.distance_km ?? null,
          discount: result.discount,
          total: result.total,
          voucher_code:
            Array.isArray(result.voucher_codes) && result.voucher_codes.length > 0
              ? result.voucher_codes.join(', ')
              : result.voucher
                ? result.voucher.code
                : null,
          voucher_codes: result.voucher_codes || [],
          items: result.items,
        },
      });
    } catch (error) {
      if (error.errorCode || error.statusCode) {
        return res.status(error.statusCode || 400).json({
          success: false,
          code: error.errorCode || undefined,
          message: error.message,
        });
      }
      next(error);
    }
  },

  // POST /api/payments/qris
  async createQris(req, res, next) {
    try {
      const data = await model.createQrisPayment({
        customerId: req.customerId,
        body: req.body || {},
      });

      return res.status(201).json({
        success: true,
        message: 'Kode QRIS dinamis berhasil dibuat.',
        data,
      });
    } catch (error) {
      if (error.errorCode || error.payment) {
        return res.status(error.statusCode || 400).json({
          success: false,
          code: error.errorCode || undefined,
          message: error.message,
          ...(error.payment ? { data: error.payment } : {}),
          ...(error.availability ? { availability: error.availability } : {}),
        });
      }
      next(error);
    }
  },

  // GET /api/payments/active
  async getActive(req, res, next) {
    try {
      const data = await model.getActivePayment(req.customerId);
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /api/payments/:id
  async getById(req, res, next) {
    try {
      const data = await model.getPaymentById({
        paymentId: req.params.id,
        customerId: req.customerId,
      });
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/payments/:id/cancel
  async cancel(req, res, next) {
    try {
      const data = await model.cancelPayment({
        paymentId: req.params.id,
        customerId: req.customerId,
      });
      return res.status(200).json({
        success: true,
        message: 'Pembayaran QRIS berhasil dibatalkan.',
        data,
      });
    } catch (error) {
      if (error.statusCode === 409 && error.payment) {
        return res.status(409).json({
          success: false,
          code: error.errorCode || undefined,
          message: error.message,
          data: error.payment,
        });
      }
      next(error);
    }
  },

  // POST /api/payments/:id/simulate-pay (Sandbox Only)
  async simulatePay(req, res, next) {
    try {
      if (String(process.env.MIDTRANS_IS_PRODUCTION).toLowerCase() === 'true') {
        return res.status(403).json({
          success: false,
          message: 'Simulasi pembayaran hanya tersedia pada mode Sandbox.',
        });
      }
      const data = await model.simulatePaymentPaid({
        paymentId: req.params.id,
        customerId: req.customerId,
      });
      return res.status(200).json({
        success: true,
        message: 'Pembayaran berhasil disimulasikan sebagai Lunas (Settlement).',
        data,
      });
    } catch (error) {
      next(error);
    }
  },

  // POST /api/payments/notification (Midtrans Webhook)
  async webhook(req, res, next) {
    try {
      const data = await model.handleWebhookNotification(req.body || {});
      return res.status(200).json({
        success: true,
        message: 'Notifikasi pembayaran diproses.',
        data,
      });
    } catch (error) {
      next(error);
    }
  },
  };
}

const paymentController = createPaymentController();
module.exports = {
  ...paymentController,
  createPaymentController,
};
