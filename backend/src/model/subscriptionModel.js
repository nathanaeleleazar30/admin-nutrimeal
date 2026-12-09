const pool = require('../lib/db');
const { getWibTimeParts } = require('../lib/checkoutSchedule');

function formatDateYmd(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const str = String(val).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

function computeDynamicDeliveryTimeSlot(row, now = new Date()) {
  const status = row?.status || 'Aktif';
  if (status === 'Dijeda') return 'Langganan dijeda';

  const remainingPortions = Number(
    row?.remaining_portions !== undefined ? row.remaining_portions : 1
  );
  if (status === 'Selesai' || remainingPortions <= 0) {
    return 'Langganan selesai';
  }

  const mealSlot = row?.meal_slot || 'Siang & Malam';
  const hasLunch = mealSlot !== 'Makan Malam';
  const hasDinner = mealSlot !== 'Makan Siang';

  const { minutesOfDay, dayName } = getWibTimeParts(now);
  const isWeekend = dayName === 'Sabtu' || dayName === 'Minggu';
  const nextDayLabel = isWeekend || dayName === 'Jumat' ? 'Senin' : 'Besok';

  if (isWeekend) {
    return hasLunch
      ? '12:00 - 13:00 WIB (Makan Siang Senin)'
      : '18:00 - 19:00 WIB (Makan Malam Senin)';
  }

  if (minutesOfDay <= 13 * 60) {
    return hasLunch
      ? '12:00 - 13:00 WIB (Makan Siang Hari Ini)'
      : '18:00 - 19:00 WIB (Makan Malam Hari Ini)';
  }

  if (minutesOfDay < 19 * 60) {
    return hasDinner
      ? '18:00 - 19:00 WIB (Makan Malam Hari Ini)'
      : `12:00 - 13:00 WIB (Makan Siang ${nextDayLabel})`;
  }

  return hasLunch
    ? `12:00 - 13:00 WIB (Makan Siang ${nextDayLabel})`
    : `18:00 - 19:00 WIB (Makan Malam ${nextDayLabel})`;
}

function formatSubscriptionRow(r, now = new Date()) {
  if (!r) return null;
  const totalDays = Number(r.total_days || 7);
  const daysRemaining = Number(r.days_remaining !== undefined ? r.days_remaining : totalDays);
  const mealSlot = r.meal_slot || 'Siang & Malam';
  const defaultPortions = mealSlot === 'Siang & Malam' ? totalDays * 2 : totalDays;
  const totalPortions = Number(r.total_portions || defaultPortions);
  const remainingPortions = Number(
    r.remaining_portions !== undefined ? r.remaining_portions : totalPortions
  );

  const formatted = {
    ...r,
    package_id: r.package_id || null,
    meal_slot: mealSlot,
    delivery_time_slot: computeDynamicDeliveryTimeSlot(
      { ...r, meal_slot: mealSlot, remaining_portions: remainingPortions },
      now
    ),
    start_date: formatDateYmd(r.start_date),
    end_date: formatDateYmd(r.end_date),
    total_days: totalDays,
    days_remaining: daysRemaining,
    total_portions: totalPortions,
    remaining_portions: remainingPortions,
    address: r.address || '',
  };
  delete formatted.auto_renew;
  return formatted;
}

const subscriptionModel = {
  formatDateYmd,
  computeDynamicDeliveryTimeSlot,
  formatSubscriptionRow,

  async getAll(filter) {
    const isObj = filter && typeof filter === 'object';
    const customerId = isObj ? filter.customerId : filter;
    const customerName = isObj ? filter.customerName : undefined;
    const hasCustomerIdFilter = isObj ? Boolean(filter.hasCustomerIdFilter) : filter !== undefined;

    if (hasCustomerIdFilter && !customerId) {
      return [];
    }

    if (customerId) {
      const sql = `
        SELECT * FROM subscriptions
        WHERE customer_id = ?
          AND status IN ('Aktif', 'Dijeda', 'Selesai')
        ORDER BY created_at DESC
      `;
      const [rows] = await pool.query(sql, [String(customerId).trim()]);
      return rows.map((r) => formatSubscriptionRow(r));
    }

    if (customerName) {
      const sql = `
        SELECT * FROM subscriptions
        WHERE customer_name = ?
          AND status IN ('Aktif', 'Dijeda', 'Selesai')
        ORDER BY created_at DESC
      `;
      const [rows] = await pool.query(sql, [String(customerName).trim()]);
      return rows.map((r) => formatSubscriptionRow(r));
    }

    const sql = `
      SELECT * FROM subscriptions
      WHERE status IN ('Aktif', 'Dijeda', 'Selesai')
      ORDER BY created_at DESC
    `;
    const [rows] = await pool.query(sql);
    return rows.map((r) => formatSubscriptionRow(r));
  },

  async getById(id) {
    const sql = 'SELECT * FROM subscriptions WHERE id = ?';
    const [rows] = await pool.query(sql, [id]);
    return formatSubscriptionRow(rows[0]);
  },

  async create(data) {
    const id = data.id || `sub-${Date.now()}`;
    const totalDays = Number(data.total_days || 7);
    const daysRemaining = Number(data.days_remaining !== undefined ? data.days_remaining : totalDays);
    const mealSlot = data.meal_slot || 'Siang & Malam';
    const defaultPortions = mealSlot === 'Siang & Malam' ? totalDays * 2 : totalDays;
    const totalPortions = Number(data.total_portions || defaultPortions);
    const remainingPortions = Number(
      data.remaining_portions !== undefined ? data.remaining_portions : totalPortions
    );
    const sql = `
      INSERT INTO subscriptions (
        id, customer_id, customer_name, customer_phone, package_id, package_name,
        meal_slot, delivery_time_slot, start_date, end_date,
        days_remaining, total_days, total_portions, remaining_portions,
        status, pause_reason, address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = [
      id,
      data.customer_id,
      data.customer_name,
      data.customer_phone || '',
      data.package_id || null,
      data.package_name,
      mealSlot,
      data.delivery_time_slot || '12:00 - 13:00 WIB',
      formatDateYmd(data.start_date),
      formatDateYmd(data.end_date),
      daysRemaining,
      totalDays,
      totalPortions,
      remainingPortions,
      data.status || 'Aktif',
      data.pause_reason || null,
      data.address || '',
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async updateStatus(id, status, pauseReason) {
    let sql = 'UPDATE subscriptions SET ';
    const params = [];
    const updates = [];

    if (status) {
      updates.push('status = ?');
      params.push(status);
    }
    if (pauseReason !== undefined) {
      updates.push('pause_reason = ?');
      params.push(pauseReason || null);
    }

    if (updates.length === 0) return this.getById(id);

    sql += updates.join(', ') + ' WHERE id = ?';
    params.push(id);

    await pool.query(sql, params);
    return this.getById(id);
  },

  async delete(id) {
    const sql = 'DELETE FROM subscriptions WHERE id = ?';
    const [result] = await pool.query(sql, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = subscriptionModel;
