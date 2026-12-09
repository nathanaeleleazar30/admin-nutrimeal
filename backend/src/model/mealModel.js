const pool = require('../lib/db');
const { normalizeDeliveryTime, parseScheduledDays } = require('../lib/checkoutSchedule');

function formatMealRow(row, counts = {}) {
  if (!row) return null;
  return {
    ...row,
    delivery_time: normalizeDeliveryTime(row.delivery_time),
    order_count: Number(counts[String(row.id)] || 0),
  };
}

async function getMealOrderCounts() {
  const counts = {};

  try {
    // 1. Hitung dari snapshot item pada transaksi QRIS yang tidak dibatalkan/kedaluwarsa
    const [payRows] = await pool.query(`
      SELECT p.request_snapshot
      FROM payments p
      INNER JOIN orders o ON o.id = p.order_id
      WHERE o.status != 'Dibatalkan'
        AND o.payment_status NOT IN ('Dibatalkan', 'Kedaluwarsa')
        AND p.request_snapshot IS NOT NULL
    `);

    for (const row of payRows || []) {
      let snap = row.request_snapshot;
      if (typeof snap === 'string') {
        try {
          snap = JSON.parse(snap);
        } catch {
          snap = null;
        }
      }
      if (snap && Array.isArray(snap.items)) {
        for (const it of snap.items) {
          if (it && it.meal_id) {
            const key = String(it.meal_id);
            counts[key] = (counts[key] || 0) + Math.max(1, Number(it.qty || 1));
          }
        }
      }
    }

    // 2. Hitung juga order COD/manual yang belum memiliki record di tabel payments
    const [orderRows] = await pool.query(`
      SELECT o.menu_name, o.portions_count
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE p.id IS NULL
        AND o.status != 'Dibatalkan'
        AND o.payment_status NOT IN ('Dibatalkan', 'Kedaluwarsa')
        AND o.menu_name IS NOT NULL
    `);

    if (orderRows && orderRows.length > 0) {
      const [allMeals] = await pool.query('SELECT id, name FROM meals');
      const byName = new Map(
        (allMeals || []).map((m) => [String(m.name || '').toLowerCase().trim(), String(m.id)])
      );
      for (const ord of orderRows) {
        const mealId = byName.get(String(ord.menu_name || '').toLowerCase().trim());
        if (mealId) {
          counts[mealId] = (counts[mealId] || 0) + Math.max(1, Number(ord.portions_count || 1));
        }
      }
    }

    // 3. Hitung juga porsi langganan harian yang sudah Terkirim
    try {
      const [subDelivRows] = await pool.query(`
        SELECT meal_id, COUNT(*) AS cnt
        FROM subscription_daily_selections
        WHERE delivery_status = 'Terkirim'
        GROUP BY meal_id
      `);
      for (const s of subDelivRows || []) {
        if (s.meal_id) {
          const key = String(s.meal_id);
          counts[key] = (counts[key] || 0) + Number(s.cnt || 0);
        }
      }
    } catch {
      // Abaikan jika tabel subscription_daily_selections belum ada
    }
  } catch (err) {
    console.warn('⚠️ [mealModel] Gagal menghitung order_count:', err.message);
  }

  return counts;
}

// Model adalah SATU-SATUNYA tempat query SQL ke database dengan placeholder '?'
const mealModel = {
  async getAll({ category, search, event, spicy_level, is_vegetarian, min_stock, day, include_inactive } = {}) {
    let sql = 'SELECT * FROM meals WHERE 1=1';
    const params = [];

    const includeInactive =
      include_inactive === true || include_inactive === '1' || include_inactive === 'true';
    if (!includeInactive) {
      sql += ' AND is_available = 1';
    }

    if (day && day !== 'Semua') {
      sql +=
        " AND (LOWER(TRIM(schedule)) = 'setiap hari' OR LOWER(TRIM(schedule)) IN ('senin - jumat', 'senin-jumat', 'senin–jumat') OR LOWER(schedule) LIKE ?)";
      params.push(`%${String(day).trim().toLowerCase()}%`);
    }

    if (category && category !== 'Semua') {
      sql += ' AND category = ?';
      params.push(category);
    }

    if (spicy_level && spicy_level !== 'Semua') {
      sql += ' AND spicy_level = ?';
      params.push(spicy_level);
    }

    if (is_vegetarian !== undefined && is_vegetarian !== null && is_vegetarian !== '') {
      sql += ' AND is_vegetarian = ?';
      params.push(Number(is_vegetarian) ? 1 : 0);
    }

    if (min_stock) {
      sql += ' AND stock_quantity >= ?';
      params.push(Number(min_stock));
    }

    if (event) {
      sql += ' AND event_tags LIKE ?';
      params.push(`%${event}%`);
    }

    if (search) {
      sql += ' AND (name LIKE ? OR description LIKE ? OR tags LIKE ? OR event_tags LIKE ?)';
      const queryPattern = `%${search}%`;
      params.push(queryPattern, queryPattern, queryPattern, queryPattern);
    }

    sql += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(sql, params);
    const counts = await getMealOrderCounts();
    let result = rows.map((r) => formatMealRow(r, counts));

    if (day && day !== 'Semua') {
      const targetLower = String(day).trim().toLowerCase();
      result = result.filter((r) =>
        parseScheduledDays(r.schedule).some((d) => d.toLowerCase() === targetLower)
      );
    }

    return result;
  },

  async getById(id) {
    const sql = 'SELECT * FROM meals WHERE id = ?';
    const [rows] = await pool.query(sql, [id]);
    if (!rows[0]) return null;
    const counts = await getMealOrderCounts();
    return formatMealRow(rows[0], counts);
  },

  async create(data) {
    const id = data.id || `item-${Date.now()}`;
    const sql = `
      INSERT INTO meals (id, name, category, calories, price, discount_percent, image_url, description, tags, spicy_level, is_vegetarian, event_tags, schedule, delivery_time, protein, fat, carbs, is_available, stock_quantity)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = [
      id,
      data.name,
      data.category,
      Number(data.calories),
      Number(data.price),
      Number(data.discount_percent || data.discountPercent || 0),
      data.image_url || data.imageUrl || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?q=80&w=800&auto=format&fit=crop',
      data.description || 'Menu katering sehat bergizi',
      Array.isArray(data.tags) ? data.tags.join(', ') : (data.tags || ''),
      data.spicy_level || data.spicyLevel || 'Tidak Pedas',
      data.is_vegetarian !== undefined
        ? (data.is_vegetarian ? 1 : 0)
        : (data.isVegetarian !== undefined ? (data.isVegetarian ? 1 : 0) : 0),
      Array.isArray(data.event_tags || data.eventTags)
        ? (data.event_tags || data.eventTags).join(', ')
        : (data.event_tags || data.eventTags || 'Rapat Kantor, Syukuran, Harian'),
      data.schedule || 'Setiap Hari',
      normalizeDeliveryTime(data.delivery_time || data.deliveryTime || '12:00 - 13:00 WIB'),
      data.protein || data.nutrition?.protein || '30g',
      data.fat || data.nutrition?.fat || '10g',
      data.carbs || data.nutrition?.carbs || '45g',
      data.is_available !== undefined
        ? (data.is_available ? 1 : 0)
        : (data.isAvailable !== undefined ? (data.isAvailable ? 1 : 0) : 1),
      Number(data.stock_quantity !== undefined ? data.stock_quantity : (data.stockQuantity !== undefined ? data.stockQuantity : 100)),
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async update(id, data) {
    const existing = await this.getById(id);
    if (!existing) return null;

    const sql = `
      UPDATE meals 
      SET name = ?, category = ?, calories = ?, price = ?, discount_percent = ?, image_url = ?, description = ?, tags = ?, spicy_level = ?, is_vegetarian = ?, event_tags = ?, schedule = ?, delivery_time = ?, protein = ?, fat = ?, carbs = ?, is_available = ?, stock_quantity = ?
      WHERE id = ?
    `;

    const rawDiscount = data.discount_percent !== undefined ? data.discount_percent : data.discountPercent;
    const rawImage = data.image_url !== undefined ? data.image_url : data.imageUrl;
    const rawDelivery = data.delivery_time !== undefined ? data.delivery_time : data.deliveryTime;
    const rawProtein = data.protein !== undefined ? data.protein : data.nutrition?.protein;
    const rawFat = data.fat !== undefined ? data.fat : data.nutrition?.fat;
    const rawCarbs = data.carbs !== undefined ? data.carbs : data.nutrition?.carbs;
    const rawAvailable = data.is_available !== undefined ? data.is_available : data.isAvailable;
    const rawTags = data.tags !== undefined ? (Array.isArray(data.tags) ? data.tags.join(', ') : data.tags) : existing.tags;
    const rawSpicy = data.spicy_level !== undefined ? data.spicy_level : (data.spicyLevel !== undefined ? data.spicyLevel : existing.spicy_level);
    const rawVeg = data.is_vegetarian !== undefined ? (data.is_vegetarian ? 1 : 0) : (data.isVegetarian !== undefined ? (data.isVegetarian ? 1 : 0) : existing.is_vegetarian);
    const rawEventTags = data.event_tags !== undefined ? (Array.isArray(data.event_tags) ? data.event_tags.join(', ') : data.event_tags) : (data.eventTags !== undefined ? (Array.isArray(data.eventTags) ? data.eventTags.join(', ') : data.eventTags) : existing.event_tags);
    const rawStock = data.stock_quantity !== undefined ? Number(data.stock_quantity) : (data.stockQuantity !== undefined ? Number(data.stockQuantity) : existing.stock_quantity);

    const params = [
      data.name !== undefined ? data.name : existing.name,
      data.category !== undefined ? data.category : existing.category,
      data.calories !== undefined ? Number(data.calories) : existing.calories,
      data.price !== undefined ? Number(data.price) : existing.price,
      rawDiscount !== undefined ? Number(rawDiscount) : existing.discount_percent,
      rawImage !== undefined ? rawImage : existing.image_url,
      data.description !== undefined ? data.description : existing.description,
      rawTags !== undefined ? rawTags : existing.tags,
      rawSpicy !== undefined ? rawSpicy : 'Tidak Pedas',
      rawVeg !== undefined ? rawVeg : 0,
      rawEventTags !== undefined ? rawEventTags : 'Rapat Kantor, Syukuran, Harian',
      data.schedule !== undefined ? data.schedule : existing.schedule,
      rawDelivery !== undefined ? normalizeDeliveryTime(rawDelivery) : existing.delivery_time,
      rawProtein !== undefined ? rawProtein : existing.protein,
      rawFat !== undefined ? rawFat : existing.fat,
      rawCarbs !== undefined ? rawCarbs : existing.carbs,
      rawAvailable !== undefined ? (rawAvailable ? 1 : 0) : existing.is_available,
      rawStock !== undefined ? rawStock : 100,
      id,
    ];

    await pool.query(sql, params);
    return this.getById(id);
  },

  async delete(id) {
    const sql = 'DELETE FROM meals WHERE id = ?';
    const [result] = await pool.query(sql, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = mealModel;
