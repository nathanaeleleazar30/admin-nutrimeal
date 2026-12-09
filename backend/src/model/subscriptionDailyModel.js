const pool = require('../lib/db');
const mealModel = require('./mealModel');
const subscriptionModel = require('./subscriptionModel');
const notificationService = require('../lib/notificationService');
const { getWibTimeParts } = require('../lib/checkoutSchedule');

const VALID_BATCHES = new Set(['Pagi/Siang', 'Sore/Malam']);

function getTodayWibYmd(now = new Date()) {
  return getWibTimeParts(now).ymd;
}

function getWibDayNameFromYmd(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return getWibTimeParts(new Date()).dayName;
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return weekdays[dt.getUTCDay()];
}

function isEveningMeal(deliveryTime) {
  const lower = String(deliveryTime || '').toLowerCase();
  return (
    lower.includes('malam') ||
    lower.includes('sore') ||
    lower.includes('17:') ||
    lower.includes('18:') ||
    lower.includes('19:') ||
    lower.includes('20:')
  );
}

function getBatchesForMealSlot(mealSlot) {
  const s = String(mealSlot || 'Siang & Malam');
  if (s === 'Makan Siang') return ['Pagi/Siang'];
  if (s === 'Makan Malam') return ['Sore/Malam'];
  return ['Pagi/Siang', 'Sore/Malam'];
}

function getBatchWindowInfo(batch) {
  if (batch === 'Sore/Malam') {
    return {
      label: 'Makan Malam',
      cutoff_hour: 17,
      cutoff_minute: 0,
      cutoff_window: '13:00–17:00 WIB',
      delivery_window: '18:00 - 19:00 WIB',
    };
  }
  return {
    label: 'Makan Siang',
    cutoff_hour: 11,
    cutoff_minute: 0,
    cutoff_window: '00:00–11:00 WIB',
    delivery_window: '12:00 - 13:00 WIB',
  };
}

function isBatchPastCutoff(dateYmd, batch, now = new Date()) {
  const wib = getWibTimeParts(now);
  if (dateYmd < wib.ymd) return true;
  if (dateYmd > wib.ymd) return false;
  const info = getBatchWindowInfo(batch);
  const cutoffMin = info.cutoff_hour * 60 + info.cutoff_minute;
  return wib.minutesOfDay > cutoffMin;
}

async function getEligibleMealsByBatch(dateYmd) {
  const dayName = getWibDayNameFromYmd(dateYmd);
  const meals = await mealModel.getAll({ day: dayName });
  const activeMeals = (meals || []).filter((m) => Number(m.is_available) === 1);

  const byBatch = {
    'Pagi/Siang': [],
    'Sore/Malam': [],
  };

  for (const m of activeMeals) {
    const b = isEveningMeal(m.delivery_time) ? 'Sore/Malam' : 'Pagi/Siang';
    byBatch[b].push(m);
  }

  for (const b of ['Pagi/Siang', 'Sore/Malam']) {
    byBatch[b].sort((a, bMeal) => Number(bMeal.order_count || 0) - Number(a.order_count || 0));
  }

  return byBatch;
}

const subscriptionDailyModel = {
  getBatchesForMealSlot,
  getBatchWindowInfo,
  isBatchPastCutoff,
  getEligibleMealsByBatch,

  /**
   * Pastikan pilihan menu otomatis (single_schedule / auto_best_seller setelah cutoff)
   * dibuat untuk semua langganan Aktif pada tanggal tertentu.
   * Langganan berstatus Dijeda / Selesai TIDAK dibuatkan pengiriman.
   */
  async ensureDailySelectionsForDate({
    dateYmd,
    forceLockBatch = null,
    subscriptionIdFilter = null,
    now = new Date(),
  }) {
    const targetDate = dateYmd || getTodayWibYmd(now);
    const eligibleByBatch = await getEligibleMealsByBatch(targetDate);

    let subSql = `
      SELECT * FROM subscriptions
      WHERE status = 'Aktif'
        AND remaining_portions > 0
        AND (start_date IS NULL OR start_date <= ?)
        AND (end_date IS NULL OR end_date >= ?)
    `;
    const subParams = [targetDate, targetDate];
    if (subscriptionIdFilter) {
      subSql += ' AND id = ?';
      subParams.push(subscriptionIdFilter);
    }

    const [subs] = await pool.query(subSql, subParams);
    if (!subs || subs.length === 0) {
      return { processed: 0, lockedBatches: [] };
    }

    const subIds = subs.map((s) => s.id);
    const placeholders = subIds.map(() => '?').join(', ');
    const [existingRows] = await pool.query(
      `SELECT * FROM subscription_daily_selections
       WHERE delivery_date = ? AND subscription_id IN (${placeholders})`,
      [targetDate, ...subIds]
    );

    const existingMap = new Map();
    for (const row of existingRows || []) {
      existingMap.set(`${row.subscription_id}__${row.delivery_batch}`, row);
    }

    let createdCount = 0;
    let lockedCount = 0;

    for (const sub of subs) {
      const batches = getBatchesForMealSlot(sub.meal_slot);
      for (const batch of batches) {
        const key = `${sub.id}__${batch}`;
        const existing = existingMap.get(key);
        const batchMeals = eligibleByBatch[batch] || [];
        const pastCutoff =
          isBatchPastCutoff(targetDate, batch, now) ||
          forceLockBatch === batch ||
          forceLockBatch === 'Semua';

        if (!existing) {
          if (batchMeals.length === 0) continue;

          if (batchMeals.length === 1) {
            await pool.query(
              `INSERT IGNORE INTO subscription_daily_selections (
                subscription_id, customer_id, delivery_date, delivery_batch,
                meal_id, selection_source, delivery_status
              ) VALUES (?, ?, ?, ?, ?, 'single_schedule', ?)`,
              [
                sub.id,
                sub.customer_id,
                targetDate,
                batch,
                batchMeals[0].id,
                pastCutoff ? 'Siap Disiapkan' : 'Menunggu Cutoff',
              ]
            );
            createdCount += 1;
          } else if (pastCutoff) {
            // Auto Best Seller: menu dengan order_count tertinggi pada sesi & hari tersebut
            await pool.query(
              `INSERT IGNORE INTO subscription_daily_selections (
                subscription_id, customer_id, delivery_date, delivery_batch,
                meal_id, selection_source, delivery_status
              ) VALUES (?, ?, ?, ?, ?, 'auto_best_seller', 'Siap Disiapkan')`,
              [sub.id, sub.customer_id, targetDate, batch, batchMeals[0].id]
            );
            createdCount += 1;
            lockedCount += 1;
          }
        } else if (existing.delivery_status === 'Menunggu Cutoff' && pastCutoff) {
          await pool.query(
            `UPDATE subscription_daily_selections
             SET delivery_status = 'Siap Disiapkan'
             WHERE id = ? AND delivery_status = 'Menunggu Cutoff'`,
            [existing.id]
          );
          lockedCount += 1;
        }
      }
    }

    return { createdCount, lockedCount };
  },

  /**
   * GET /api/subscriptions/:id/daily-selections?date=YYYY-MM-DD
   */
  async getDailySelectionsForSubscription(subscriptionId, dateYmd, now = new Date()) {
    const sub = await subscriptionModel.getById(subscriptionId);
    if (!sub) return null;

    const targetDate = dateYmd || getTodayWibYmd(now);
    if (sub.status === 'Aktif' && sub.remaining_portions > 0) {
      await this.ensureDailySelectionsForDate({
        dateYmd: targetDate,
        subscriptionIdFilter: subscriptionId,
        now,
      });
    }

    const eligibleByBatch = await getEligibleMealsByBatch(targetDate);
    const [rows] = await pool.query(
      `SELECT sds.*, m.name AS meal_name, m.image_url AS meal_image, m.calories AS meal_calories
       FROM subscription_daily_selections sds
       LEFT JOIN meals m ON m.id = sds.meal_id
       WHERE sds.subscription_id = ? AND sds.delivery_date = ?`,
      [subscriptionId, targetDate]
    );

    const byBatch = new Map((rows || []).map((r) => [r.delivery_batch, r]));
    const batches = getBatchesForMealSlot(sub.meal_slot);

    const selections = batches.map((batch) => {
      const row = byBatch.get(batch);
      const info = getBatchWindowInfo(batch);
      const pastCutoff = isBatchPastCutoff(targetDate, batch, now);
      const availableMeals = eligibleByBatch[batch] || [];
      const isPaused = sub.status !== 'Aktif' || sub.remaining_portions <= 0;

      return {
        id: row ? row.id : null,
        delivery_batch: batch,
        session_label: info.label,
        cutoff_window: info.cutoff_window,
        delivery_window: info.delivery_window,
        meal_id: row ? row.meal_id : null,
        meal_name: row ? row.meal_name : null,
        meal_image: row ? row.meal_image : null,
        meal_calories: row ? row.meal_calories : null,
        selection_source: row ? row.selection_source : null,
        delivery_status: isPaused ? 'Dijeda' : row ? row.delivery_status : 'Menunggu Cutoff',
        is_locked: Boolean(pastCutoff || isPaused || (row && row.delivery_status !== 'Menunggu Cutoff')),
        available_meals: availableMeals.map((m) => ({
          id: m.id,
          name: m.name,
          category: m.category,
          calories: m.calories,
          image_url: m.image_url,
          order_count: m.order_count || 0,
        })),
      };
    });

    return {
      subscription_id: sub.id,
      package_name: sub.package_name,
      status: sub.status,
      meal_slot: sub.meal_slot,
      total_portions: sub.total_portions,
      remaining_portions: sub.remaining_portions,
      total_days: sub.total_days,
      days_remaining: sub.days_remaining,
      date: targetDate,
      selections,
    };
  },

  /**
   * POST /api/subscriptions/:id/select-meal
   */
  async selectMealForDate({ subscriptionId, dateYmd, deliveryBatch, mealId, now = new Date() }) {
    const sub = await subscriptionModel.getById(subscriptionId);
    if (!sub) {
      const err = new Error('Data langganan tidak ditemukan.');
      err.statusCode = 404;
      throw err;
    }

    if (sub.status !== 'Aktif') {
      const err = new Error(`Langganan berstatus "${sub.status}", menu tidak dapat dipilih saat ini.`);
      err.statusCode = 400;
      throw err;
    }

    if (Number(sub.remaining_portions) <= 0) {
      const err = new Error('Kuota porsi langganan Anda sudah habis.');
      err.statusCode = 400;
      throw err;
    }

    if (!VALID_BATCHES.has(deliveryBatch)) {
      const err = new Error('delivery_batch wajib bernilai "Pagi/Siang" atau "Sore/Malam".');
      err.statusCode = 400;
      throw err;
    }

    const allowedBatches = getBatchesForMealSlot(sub.meal_slot);
    if (!allowedBatches.includes(deliveryBatch)) {
      const err = new Error(`Paket langganan Anda (${sub.meal_slot}) tidak mencakup sesi ${deliveryBatch}.`);
      err.statusCode = 400;
      throw err;
    }

    const targetDate = dateYmd || getTodayWibYmd(now);
    const wib = getWibTimeParts(now);

    if (targetDate < wib.ymd) {
      const err = new Error('Tidak dapat memilih menu untuk tanggal yang sudah lewat.');
      err.statusCode = 400;
      throw err;
    }

    if (isBatchPastCutoff(targetDate, deliveryBatch, now)) {
      const info = getBatchWindowInfo(deliveryBatch);
      const err = new Error(
        `Batas waktu pemilihan menu ${info.label} (${info.cutoff_window}) sudah berakhir.`
      );
      err.statusCode = 400;
      throw err;
    }

    const eligibleByBatch = await getEligibleMealsByBatch(targetDate);
    const eligibleList = eligibleByBatch[deliveryBatch] || [];
    const chosenMeal = eligibleList.find((m) => String(m.id) === String(mealId));
    if (!chosenMeal) {
      const err = new Error('Menu yang dipilih tidak tersedia pada jadwal hari dan sesi tersebut.');
      err.statusCode = 400;
      throw err;
    }

    await pool.query(
      `INSERT INTO subscription_daily_selections (
        subscription_id, customer_id, delivery_date, delivery_batch,
        meal_id, selection_source, delivery_status
      ) VALUES (?, ?, ?, ?, ?, 'customer', 'Menunggu Cutoff')
      ON DUPLICATE KEY UPDATE
        meal_id = VALUES(meal_id),
        selection_source = 'customer',
        delivery_status = 'Menunggu Cutoff'`,
      [sub.id, sub.customer_id, targetDate, deliveryBatch, chosenMeal.id]
    );

    return this.getDailySelectionsForSubscription(sub.id, targetDate, now);
  },

  /**
   * GET /api/subscriptions/daily-queue?date=YYYY-MM-DD&batch=...
   */
  async getDailyQueue({ dateYmd, batch = 'Semua', now = new Date() }) {
    const targetDate = dateYmd || getTodayWibYmd(now);
    await this.ensureDailySelectionsForDate({ dateYmd: targetDate, now });

    let sql = `
      SELECT
        sds.id AS selection_id,
        sds.subscription_id,
        sds.customer_id,
        sds.delivery_date,
        sds.delivery_batch,
        sds.meal_id,
        sds.selection_source,
        sds.delivery_status,
        s.customer_name,
        s.customer_phone,
        s.package_name,
        s.meal_slot,
        s.total_portions,
        s.remaining_portions,
        s.total_days,
        s.days_remaining,
        s.address,
        s.status AS subscription_status,
        m.name AS meal_name,
        m.image_url AS meal_image,
        m.category AS meal_category
      FROM subscription_daily_selections sds
      INNER JOIN subscriptions s ON s.id = sds.subscription_id
      LEFT JOIN meals m ON m.id = sds.meal_id
      WHERE sds.delivery_date = ?
        AND s.status = 'Aktif'
    `;
    const params = [targetDate];
    if (batch && VALID_BATCHES.has(batch)) {
      sql += ' AND sds.delivery_batch = ?';
      params.push(batch);
    }
    sql += ' ORDER BY sds.delivery_batch ASC, sds.created_at ASC';

    const [rows] = await pool.query(sql, params);

    // Hitung Rekap Dapur per menu
    const summaryMap = new Map();
    const items = (rows || []).map((r) => {
      const pastCutoff = isBatchPastCutoff(targetDate, r.delivery_batch, now);
      const isLocked = pastCutoff || r.delivery_status !== 'Menunggu Cutoff';

      const sumKey = `${r.delivery_batch}__${r.meal_id}`;
      const prevSum = summaryMap.get(sumKey) || {
        meal_id: r.meal_id,
        meal_name: r.meal_name || 'Menu Terhapus',
        delivery_batch: r.delivery_batch,
        portions: 0,
      };
      prevSum.portions += 1;
      summaryMap.set(sumKey, prevSum);

      return {
        ...r,
        delivery_date: targetDate,
        total_portions: Number(r.total_portions || 0),
        remaining_portions: Number(r.remaining_portions || 0),
        total_days: Number(r.total_days || 0),
        days_remaining: Number(r.days_remaining || 0),
        is_locked: isLocked,
      };
    });

    const kitchenSummary = Array.from(summaryMap.values()).sort((a, b) => b.portions - a.portions);

    return {
      date: targetDate,
      current_time_wib: getWibTimeParts(now).timeLabel,
      lock_status: {
        'Pagi/Siang': isBatchPastCutoff(targetDate, 'Pagi/Siang', now),
        'Sore/Malam': isBatchPastCutoff(targetDate, 'Sore/Malam', now),
      },
      kitchen_summary: kitchenSummary,
      items,
    };
  },

  /**
   * POST /api/subscriptions/daily-queue/lock-session
   */
  async lockSessionAndAssignBestSeller({ dateYmd, batch = 'Semua', now = new Date() }) {
    const targetDate = dateYmd || getTodayWibYmd(now);
    const result = await this.ensureDailySelectionsForDate({
      dateYmd: targetDate,
      forceLockBatch: batch,
      now,
    });
    const queue = await this.getDailyQueue({ dateYmd: targetDate, batch, now });
    return {
      ...result,
      queue,
    };
  },

  /**
   * PATCH /api/subscriptions/daily-queue/:selectionId/status
   */
  async updateDeliveryStatus(selectionId, nextStatus) {
    const validStatuses = new Set([
      'Menunggu Cutoff',
      'Siap Disiapkan',
      'Dalam Pengiriman',
      'Terkirim',
      'Dijeda',
    ]);
    if (!validStatuses.has(nextStatus)) {
      const err = new Error('Status pengiriman tidak valid.');
      err.statusCode = 400;
      throw err;
    }

    const conn = await pool.getConnection();
    let notifyPayload = null;
    let updatedSelection = null;

    try {
      await conn.beginTransaction();

      const [selRows] = await conn.query(
        `SELECT sds.*, m.name AS meal_name
         FROM subscription_daily_selections sds
         LEFT JOIN meals m ON m.id = sds.meal_id
         WHERE sds.id = ? FOR UPDATE`,
        [selectionId]
      );
      const sel = selRows && selRows[0];
      if (!sel) {
        const err = new Error('Antrean pengiriman harian tidak ditemukan.');
        err.statusCode = 404;
        throw err;
      }

      const [subRows] = await conn.query(
        'SELECT * FROM subscriptions WHERE id = ? FOR UPDATE',
        [sel.subscription_id]
      );
      const sub = subRows && subRows[0];
      if (!sub) {
        const err = new Error('Data langganan terkait tidak ditemukan.');
        err.statusCode = 404;
        throw err;
      }

      const alreadyDelivered = sel.delivery_status === 'Terkirim';

      await conn.query(
        'UPDATE subscription_daily_selections SET delivery_status = ? WHERE id = ?',
        [nextStatus, selectionId]
      );

      if (nextStatus === 'Terkirim' && !alreadyDelivered) {
        const prevRemaining = Number(sub.remaining_portions || 0);
        const newRemaining = Math.max(0, prevRemaining - 1);
        const portionsPerDay = sub.meal_slot === 'Siang & Malam' ? 2 : sub.meal_slot === 'Full Day (3x)' ? 3 : 1;
        const newDaysRemaining =
          newRemaining <= 0 ? 0 : Math.max(0, Math.ceil(newRemaining / portionsPerDay));
        const newSubStatus = newRemaining <= 0 ? 'Selesai' : sub.status;

        await conn.query(
          `UPDATE subscriptions
           SET remaining_portions = ?,
               days_remaining = ?,
               status = ?
           WHERE id = ?`,
          [newRemaining, newDaysRemaining, newSubStatus, sub.id]
        );

        notifyPayload = {
          customerId: sub.customer_id,
          title: `Pengiriman Langganan Terkirim! 🍱`,
          body: `Menu ${sel.meal_name || 'katering'} (${sel.delivery_batch}) sudah terkirim. Sisa kuota Anda: ${newRemaining}/${sub.total_portions} porsi.`,
          route: '/langganan-saya',
          type: 'subscription',
        };
      }

      const [freshRows] = await conn.query(
        'SELECT * FROM subscription_daily_selections WHERE id = ?',
        [selectionId]
      );
      updatedSelection = freshRows[0];

      await conn.commit();
    } catch (err) {
      try {
        await conn.rollback();
      } catch {}
      throw err;
    } finally {
      conn.release();
    }

    if (notifyPayload) {
      try {
        await notificationService.sendToCustomer(notifyPayload);
      } catch (notifErr) {
        console.warn('⚠️ Gagal kirim notif langganan terkirim:', notifErr.message);
      }
    }

    return updatedSelection;
  },

  /**
   * GET /api/subscriptions/:id/history
   */
  async getSubscriptionHistory(subscriptionId) {
    const sub = await subscriptionModel.getById(subscriptionId);
    if (!sub) return null;

    const [rows] = await pool.query(
      `SELECT sds.*, m.name AS meal_name, m.image_url AS meal_image
       FROM subscription_daily_selections sds
       LEFT JOIN meals m ON m.id = sds.meal_id
       WHERE sds.subscription_id = ?
       ORDER BY sds.delivery_date DESC, sds.delivery_batch ASC`,
      [subscriptionId]
    );

    return {
      subscription: sub,
      history: (rows || []).map((r) => ({
        ...r,
        delivery_date: r.delivery_date ? String(r.delivery_date).slice(0, 10) : '',
      })),
    };
  },
};

module.exports = subscriptionDailyModel;
