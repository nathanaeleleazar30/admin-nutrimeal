const pool = require('../lib/db');
const { getWibTimeParts } = require('../lib/checkoutSchedule');
const { computeDynamicShippingFee } = require('../lib/shipping');

function getDefaultWibDay() {
  const dayName = getWibTimeParts(new Date()).dayName;
  return ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'].includes(dayName) ? dayName : 'Senin';
}

function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

async function enrichOrders(rows, dbPool = pool) {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const orderIds = rows.map((r) => r.id).filter(Boolean);
  const paymentByOrderId = new Map();
  if (orderIds.length > 0) {
    try {
      const placeholders = orderIds.map(() => '?').join(', ');
      const [payRows] = await dbPool.query(
        `SELECT order_id, status AS payment_tx_status, gross_amount, request_snapshot
         FROM payments
         WHERE order_id IN (${placeholders})
         ORDER BY CASE WHEN status = 'paid' THEN 0 ELSE 1 END, created_at DESC`,
        orderIds
      );
      for (const p of payRows || []) {
        if (!paymentByOrderId.has(p.order_id)) {
          paymentByOrderId.set(p.order_id, p);
        }
      }
    } catch (_) {
      // Abaikan jika tabel payments belum tersedia
    }
  }

  const mealById = new Map();
  const mealByLowerName = new Map();
  try {
    const [mealRows] = await dbPool.query('SELECT id, name, price, image_url FROM meals');
    for (const m of mealRows || []) {
      mealById.set(String(m.id), m);
      if (m.name) {
        mealByLowerName.set(String(m.name).trim().toLowerCase(), m);
      }
    }
  } catch (_) {}

  const customerIds = Array.from(
    new Set(rows.map((r) => r.customer_id).filter(Boolean))
  );
  const addressCoordsByCustomer = new Map();
  if (customerIds.length > 0) {
    try {
      const placeholders = customerIds.map(() => '?').join(', ');
      const [addrRows] = await dbPool.query(
        `SELECT customer_id, address, latitude, longitude
         FROM customer_addresses
         WHERE customer_id IN (${placeholders})
           AND latitude IS NOT NULL AND longitude IS NOT NULL`,
        customerIds
      );
      for (const a of addrRows || []) {
        const key = `${a.customer_id}::${String(a.address || '').trim().toLowerCase()}`;
        if (!addressCoordsByCustomer.has(key)) {
          addressCoordsByCustomer.set(key, {
            latitude: a.latitude,
            longitude: a.longitude,
          });
        }
      }
    } catch (_) {}
  }

  return rows.map((row) => {
    const payment = paymentByOrderId.get(row.id) || null;
    const snapshot = safeJsonParse(payment?.request_snapshot, null);
    const breakdown = snapshot?.breakdown || null;

    const orderCode = String(row.id || '').startsWith('#')
      ? String(row.id)
      : `#${row.id}`;

    const notesParts = [];
    if (row.kitchen_notes && String(row.kitchen_notes).trim()) {
      notesParts.push(String(row.kitchen_notes).trim());
    }
    if (
      row.courier_notes &&
      String(row.courier_notes).trim() &&
      String(row.courier_notes).trim() !== String(row.kitchen_notes || '').trim()
    ) {
      notesParts.push(String(row.courier_notes).trim());
    }
    if (notesParts.length === 0 && snapshot?.delivery?.address_detail) {
      notesParts.push(String(snapshot.delivery.address_detail).trim());
    }
    if (notesParts.length === 0 && row.address_detail && String(row.address_detail).trim()) {
      notesParts.push(String(row.address_detail).trim());
    }
    const notes = notesParts.length > 0 ? notesParts.join(' • ') : null;

    const totalPrice = Number(row.total_price ?? breakdown?.total ?? 0);
    let subtotal = totalPrice;
    let shippingFee = 0;
    let distanceKm = null;
    let discount = 0;
    let voucherCode = null;
    let items = [];

    if (snapshot) {
      subtotal = Number(breakdown?.subtotal ?? totalPrice);
      shippingFee = Number(breakdown?.shipping_fee ?? 0);
      discount = Number(breakdown?.discount ?? 0);
      voucherCode =
        snapshot.voucher_code ||
        (Array.isArray(snapshot.voucher_codes) && snapshot.voucher_codes.length > 0
          ? snapshot.voucher_codes.join(', ')
          : null) ||
        null;

      if (breakdown?.distance_km !== undefined && breakdown?.distance_km !== null) {
        distanceKm = Number(breakdown.distance_km);
      } else if (snapshot.distance_km !== undefined && snapshot.distance_km !== null) {
        distanceKm = Number(snapshot.distance_km);
      } else if (!snapshot.is_subscription && shippingFee > 0 && row.customer_id && row.customer_address) {
        const addrKey = `${row.customer_id}::${String(row.customer_address).trim().toLowerCase()}`;
        const coords = addressCoordsByCustomer.get(addrKey);
        if (coords) {
          distanceKm = computeDynamicShippingFee(coords).distanceKm;
        }
      }

      if (Array.isArray(snapshot.items) && snapshot.items.length > 0) {
        items = snapshot.items.map((it) => {
          const mealId = it.meal_id ? String(it.meal_id) : null;
          const lookupName = String(it.menu_name || it.name || '').trim().toLowerCase();
          const mealRec = (mealId && mealById.get(mealId)) || mealByLowerName.get(lookupName) || null;
          const qty = Math.max(1, Number(it.quantity ?? it.qty ?? 1));
          const unitPrice = Number(it.unit_price ?? mealRec?.price ?? 0);
          const lineTotal = Number(it.line_total ?? unitPrice * qty);
          return {
            meal_id: mealId,
            menu_name: it.menu_name || it.name || row.menu_name || row.package_name || 'Menu NutriMeal',
            image_url: it.image_url || mealRec?.image_url || '',
            quantity: qty,
            unit_price: unitPrice,
            line_total: lineTotal,
          };
        });
      } else if (snapshot.is_subscription && snapshot.package) {
        const pkg = snapshot.package;
        const qty = Math.max(1, Number(row.portions_count || 1));
        const unitPrice = Number(pkg.price ?? subtotal);
        items = [
          {
            meal_id: pkg.id ? String(pkg.id) : null,
            menu_name: pkg.name || row.package_name || 'Paket Langganan NutriMeal',
            image_url: '',
            quantity: qty,
            unit_price: unitPrice,
            line_total: subtotal,
          },
        ];
      }
    }

    if (items.length === 0) {
      const lookupName = String(row.menu_name || row.package_name || '').trim().toLowerCase();
      const matchedMeal = mealByLowerName.get(lookupName) || null;
      const qty = Math.max(1, Number(row.portions_count || 1));
      const unitPrice = Math.round(totalPrice / qty);
      items = [
        {
          meal_id: matchedMeal?.id ? String(matchedMeal.id) : null,
          menu_name: row.menu_name || row.package_name || 'Pesanan NutriMeal',
          image_url: matchedMeal?.image_url || '',
          quantity: qty,
          unit_price: unitPrice,
          line_total: totalPrice,
        },
      ];
    }

    return {
      ...row,
      order_code: orderCode,
      status: row.status,
      payment_status: row.payment_status,
      payment_method: row.payment_method || 'QRIS',
      created_at: row.created_at,
      delivery_address: row.customer_address || '',
      delivery_batch: row.delivery_batch || 'Pagi/Siang',
      delivery_schedule: row.delivery_schedule || '12:00 - 13:00 WIB',
      notes,
      subtotal,
      shipping_fee: shippingFee,
      distance_km: distanceKm,
      discount,
      voucher_code: voucherCode,
      total_price: totalPrice,
      items,
    };
  });
}

const orderModel = {
  async getAll({ status, batch, day, search, customer_id } = {}) {
    let sql = 'SELECT * FROM orders WHERE 1=1';
    const params = [];

    if (customer_id) {
      sql += ' AND customer_id = ?';
      params.push(customer_id);
    }

    if (status && status !== 'Semua') {
      sql += ' AND status = ?';
      params.push(status);
    }

    if (batch && batch !== 'Semua') {
      sql += ' AND delivery_batch = ?';
      params.push(batch);
    }

    if (day && day !== 'Semua' && day !== 'Semua Hari') {
      sql += ' AND day = ?';
      params.push(day);
    }

    if (search) {
      sql += ' AND (id LIKE ? OR customer_name LIKE ? OR package_name LIKE ? OR customer_phone LIKE ? OR customer_address LIKE ? OR courier_name LIKE ?)';
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    sql += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(sql, params);
    return enrichOrders(rows, pool);
  },

  async getById(id) {
    const sql = 'SELECT * FROM orders WHERE id = ?';
    const [rows] = await pool.query(sql, [id]);
    if (!rows || !rows[0]) return null;
    const [enriched] = await enrichOrders([rows[0]], pool);
    return enriched || null;
  },

  async create(data) {
    const id =
      data.id ||
      `ORD-${require('node:crypto').randomBytes(4).toString('hex').toUpperCase()}`;
    const customer_id = data.customer_id || data.customerId || null;
    const sql = `
      INSERT INTO orders (
        id, customer_id, customer_name, customer_phone, customer_address, address_detail, customer_type,
        package_name, package_detail, menu_name, menu_detail, portions_count,
        delivery_schedule, delivery_batch, day, status, total_price,
        payment_method, payment_status, courier_name, courier_notes, kitchen_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = [
      id,
      customer_id,
      data.customer_name,
      data.customer_phone,
      data.customer_address,
      data.address_detail || null,
      data.customer_type || 'Personal',
      data.package_name,
      data.package_detail || null,
      data.menu_name || null,
      data.menu_detail || null,
      Number(data.portions_count || 1),
      data.delivery_schedule || (data.delivery_batch === 'Sore/Malam' ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB'),
      data.delivery_batch || 'Pagi/Siang',
      data.day || getDefaultWibDay(),
      data.status || 'Menunggu Pembayaran',
      Number(data.total_price),
      data.payment_method || 'QRIS',
      data.payment_status || 'Menunggu Pembayaran',
      data.courier_name || null,
      data.courier_notes || null,
      data.kitchen_notes || null,
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async updateStatus(id, status) {
    const existing = await this.getById(id);
    if (!existing) return null;
    if (
      ['Diterima', 'Diproses', 'Dikirim', 'Selesai'].includes(status) &&
      !['Lunas', 'COD'].includes(existing.payment_status)
    ) {
      const err = new Error(
        'Pesanan belum dibayar (Lunas/COD), status tidak dapat diproses atau dikirim'
      );
      err.status = 409;
      err.statusCode = 409;
      throw err;
    }
    const sql = 'UPDATE orders SET status = ? WHERE id = ?';
    await pool.query(sql, [status, id]);
    return this.getById(id);
  },

  async update(id, data) {
    const existing = await this.getById(id);
    if (!existing) return null;
    const effectivePaymentStatus = data.payment_status || existing.payment_status;
    if (
      data.status &&
      ['Diterima', 'Diproses', 'Dikirim', 'Selesai'].includes(data.status) &&
      !['Lunas', 'COD'].includes(effectivePaymentStatus)
    ) {
      const err = new Error(
        'Pesanan belum dibayar (Lunas/COD), status tidak dapat diproses atau dikirim'
      );
      err.status = 409;
      err.statusCode = 409;
      throw err;
    }

    const sql = `
      UPDATE orders
      SET status = ?, courier_name = ?, courier_notes = ?, kitchen_notes = ?, delivery_batch = ?, delivery_schedule = ?
      WHERE id = ?
    `;
    const params = [
      data.status !== undefined ? data.status : existing.status,
      data.courier_name !== undefined ? data.courier_name : existing.courier_name,
      data.courier_notes !== undefined ? data.courier_notes : existing.courier_notes,
      data.kitchen_notes !== undefined ? data.kitchen_notes : existing.kitchen_notes,
      data.delivery_batch !== undefined ? data.delivery_batch : existing.delivery_batch,
      data.delivery_schedule !== undefined ? data.delivery_schedule : existing.delivery_schedule,
      id,
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async enrichOrders(rows, dbPool = pool) {
    return enrichOrders(rows, dbPool);
  },

  async delete(id) {
    const sql = 'DELETE FROM orders WHERE id = ?';
    const [result] = await pool.query(sql, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = orderModel;
