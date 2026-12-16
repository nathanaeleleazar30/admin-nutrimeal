/**
 * Aturan jam batas checkout & jadwal hari menu katering NutriMeal (WIB / UTC+7):
 * - Makan Siang (Pagi/Siang): checkout 00:00 - 11:00 WIB, antar 12:00 - 13:00 WIB
 * - Makan Malam (Sore/Malam): checkout 13:00 - 17:00 WIB, antar 18:00 - 19:00 WIB
 * - Jadwal menu operasional default: Senin - Jumat
 */

const LUNCH_START_MIN = 0; // 00:00 WIB
const LUNCH_END_MIN = 11 * 60; // 11:00 WIB
const DINNER_START_MIN = 13 * 60; // 13:00 WIB
const DINNER_END_MIN = 17 * 60; // 17:00 WIB

const ID_WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const OPERATIONAL_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];
const ALL_WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const ID_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function getWibTimeParts(now = new Date()) {
  const wibMillis = now.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(wibMillis);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const minutesOfDay = hour * 60 + minute;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth();
  const ddNum = d.getUTCDate();
  const monthStr = String(monthIdx + 1).padStart(2, '0');
  const ddStr = String(ddNum).padStart(2, '0');
  const dayName = ID_WEEKDAYS[d.getUTCDay()];

  return {
    hour,
    minute,
    minutesOfDay,
    timeLabel: `${hh}:${mm} WIB`,
    dayName,
    ymd: `${yyyy}-${monthStr}-${ddStr}`,
    dateLabel: `${ddNum} ${ID_MONTHS[monthIdx]} ${yyyy}`,
  };
}

function isEveningIndicator(text) {
  if (!text) return false;
  const lower = String(text).toLowerCase();
  return (
    lower.includes('malam') ||
    lower.includes('sore') ||
    lower.includes('17:') ||
    lower.includes('17.') ||
    lower.includes('18:') ||
    lower.includes('18.') ||
    lower.includes('19:') ||
    lower.includes('19.') ||
    lower.includes('20:') ||
    lower.includes('20.')
  );
}

function parseScheduledDays(schedule) {
  if (schedule === undefined || schedule === null) {
    return [...OPERATIONAL_DAYS];
  }
  const raw = String(schedule).trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  if (lower.includes('belum')) return [];
  if (
    lower === 'setiap hari' ||
    lower === 'senin - jumat' ||
    lower === 'senin-jumat' ||
    lower === 'senin–jumat' ||
    lower === 'senin s/d jumat'
  ) {
    return [...OPERATIONAL_DAYS];
  }
  return ALL_WEEKDAYS.filter((day) => lower.includes(day.toLowerCase()));
}

function normalizeDeliveryTime(deliveryTime) {
  return isEveningIndicator(deliveryTime) ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB';
}

function resolveDeliveryBatch({ deliveryBatch, deliverySchedule, items } = {}) {
  if (deliveryBatch === 'Sore/Malam') return 'Sore/Malam';
  if (deliveryBatch === 'Pagi/Siang') return 'Pagi/Siang';

  if (isEveningIndicator(deliverySchedule)) {
    return 'Sore/Malam';
  }

  if (Array.isArray(items) && items.length > 0) {
    const hasEveningMeal = items.some((it) => isEveningIndicator(it?.delivery_time));
    if (hasEveningMeal) {
      return 'Sore/Malam';
    }
  }

  return 'Pagi/Siang';
}

function getMealOrderAvailability(meal, now = new Date()) {
  const deliveryTime = meal?.delivery_time || meal?.deliveryTime || '12:00 - 13:00 WIB';
  const batch = isEveningIndicator(deliveryTime) ? 'Sore/Malam' : 'Pagi/Siang';
  const isDinner = batch === 'Sore/Malam';
  const startMin = isDinner ? DINNER_START_MIN : LUNCH_START_MIN;
  const endMin = isDinner ? DINNER_END_MIN : LUNCH_END_MIN;
  const checkoutWindow = isDinner ? '13:00 - 17:00 WIB' : '00:00 - 11:00 WIB';
  const cutoffWindow = isDinner ? '13:00–17:00 WIB' : '00:00–11:00 WIB';
  const deliveryWindow = isDinner ? '18:00 - 19:00 WIB' : '12:00 - 13:00 WIB';
  const sessionLabel = isDinner ? 'Makan Malam' : 'Makan Siang';

  const scheduledDays = parseScheduledDays(meal?.schedule);
  const currentWib = getWibTimeParts(now);

  if (scheduledDays.length === 0) {
    return {
      can_order_now: false,
      session: batch,
      session_label: sessionLabel,
      delivery_batch: batch,
      checkout_window: checkoutWindow,
      cutoff_window: cutoffWindow,
      delivery_window: deliveryWindow,
      scheduled_days: [],
      next_available_day: null,
      next_available_date: null,
      next_available_date_label: null,
      next_available_time: checkoutWindow,
      next_available_label: 'Belum dijadwalkan',
      reason: 'Menu belum memiliki jadwal tayang.',
    };
  }

  const isScheduledToday = scheduledDays.includes(currentWib.dayName);
  const isWithinTimeWindow =
    currentWib.minutesOfDay >= startMin && currentWib.minutesOfDay <= endMin;

  if (isScheduledToday && isWithinTimeWindow) {
    return {
      can_order_now: true,
      session: batch,
      session_label: sessionLabel,
      delivery_batch: batch,
      checkout_window: checkoutWindow,
      cutoff_window: cutoffWindow,
      delivery_window: deliveryWindow,
      scheduled_days: scheduledDays,
      next_available_day: currentWib.dayName,
      next_available_date: currentWib.ymd,
      next_available_date_label: currentWib.dateLabel,
      next_available_time: checkoutWindow,
      next_available_label: `${currentWib.dayName}, ${currentWib.dateLabel} • ${checkoutWindow}`,
      reason: null,
    };
  }

  if (isScheduledToday && currentWib.minutesOfDay < startMin) {
    const label = `${currentWib.dayName}, ${currentWib.dateLabel} • ${checkoutWindow}`;
    return {
      can_order_now: false,
      session: batch,
      session_label: sessionLabel,
      delivery_batch: batch,
      checkout_window: checkoutWindow,
      cutoff_window: cutoffWindow,
      delivery_window: deliveryWindow,
      scheduled_days: scheduledDays,
      next_available_day: currentWib.dayName,
      next_available_date: currentWib.ymd,
      next_available_date_label: currentWib.dateLabel,
      next_available_time: checkoutWindow,
      next_available_label: label,
      reason: `Checkout ${sessionLabel} dibuka pukul ${checkoutWindow}.`,
    };
  }

  for (let offset = 1; offset <= 14; offset += 1) {
    const futureDate = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const futureWib = getWibTimeParts(futureDate);
    if (scheduledDays.includes(futureWib.dayName)) {
      const label = `${futureWib.dayName}, ${futureWib.dateLabel} • ${checkoutWindow}`;
      return {
        can_order_now: false,
        session: batch,
        session_label: sessionLabel,
        delivery_batch: batch,
        checkout_window: checkoutWindow,
        cutoff_window: cutoffWindow,
        delivery_window: deliveryWindow,
        scheduled_days: scheduledDays,
        next_available_day: futureWib.dayName,
        next_available_date: futureWib.ymd,
        next_available_date_label: futureWib.dateLabel,
        next_available_time: checkoutWindow,
        next_available_label: label,
        reason: isScheduledToday
          ? `Batas waktu checkout ${sessionLabel} hari ini sudah berakhir.`
          : `Menu tersedia pada hari ${scheduledDays.join(', ')}.`,
      };
    }
  }

  return {
    can_order_now: false,
    session: batch,
    session_label: sessionLabel,
    delivery_batch: batch,
    checkout_window: checkoutWindow,
    cutoff_window: cutoffWindow,
    delivery_window: deliveryWindow,
    scheduled_days: scheduledDays,
    next_available_day: null,
    next_available_date: null,
    next_available_date_label: null,
    next_available_time: checkoutWindow,
    next_available_label: 'Belum dijadwalkan',
    reason: 'Menu belum dijadwalkan.',
  };
}

function getCheckoutSlotsStatus(now = new Date()) {
  const { minutesOfDay, timeLabel, dayName, ymd, dateLabel } = getWibTimeParts(now);
  const lunchOpen = minutesOfDay >= LUNCH_START_MIN && minutesOfDay <= LUNCH_END_MIN;
  const dinnerOpen = minutesOfDay >= DINNER_START_MIN && minutesOfDay <= DINNER_END_MIN;

  return {
    current_time_wib: timeLabel,
    current_day: dayName,
    current_date: ymd,
    current_date_label: dateLabel,
    slots: {
      'Pagi/Siang': {
        label: 'Makan Siang',
        is_open: lunchOpen,
        checkout_window: '00:00 - 11:00 WIB',
        cutoff_window: '00:00–11:00 WIB',
        delivery_window: '12:00 - 13:00 WIB',
      },
      'Sore/Malam': {
        label: 'Makan Malam',
        is_open: dinnerOpen,
        checkout_window: '13:00 - 17:00 WIB',
        cutoff_window: '13:00–17:00 WIB',
        delivery_window: '18:00 - 19:00 WIB',
      },
    },
  };
}

function validateCheckoutWindow({ deliveryBatch, deliverySchedule, items, now = new Date() } = {}) {
  const batch = resolveDeliveryBatch({ deliveryBatch, deliverySchedule, items });
  const { minutesOfDay, timeLabel } = getWibTimeParts(now);

  if (Array.isArray(items) && items.length > 0) {
    for (const item of items) {
      if (item && (item.schedule !== undefined || item.delivery_time !== undefined)) {
        const avail = getMealOrderAvailability(item, now);
        if (!avail.can_order_now) {
          const mealName = item.name || 'Menu ini';
          const err = new Error(
            avail.next_available_label === 'Belum dijadwalkan'
              ? `Menu "${mealName}" belum dijadwalkan untuk pemesanan.`
              : `Menu "${mealName}" belum masuk waktu checkout. Tersedia: ${avail.next_available_label}.`
          );
          err.statusCode = 400;
          err.errorCode = 'CHECKOUT_WINDOW_CLOSED';
          err.batch = avail.delivery_batch;
          err.availability = avail;
          throw err;
        }
      }
    }
  }

  if (batch === 'Pagi/Siang') {
    if (minutesOfDay < LUNCH_START_MIN || minutesOfDay > LUNCH_END_MIN) {
      const err = new Error(
        `Batas waktu checkout menu Makan Siang adalah pukul 00:00 - 11:00 WIB (saat ini ${timeLabel}).`
      );
      err.statusCode = 400;
      err.errorCode = 'CHECKOUT_WINDOW_CLOSED';
      err.batch = batch;
      throw err;
    }
    return batch;
  }

  if (minutesOfDay < DINNER_START_MIN || minutesOfDay > DINNER_END_MIN) {
    const err = new Error(
      `Batas waktu checkout menu Makan Malam adalah pukul 13:00 - 17:00 WIB (saat ini ${timeLabel}).`
    );
    err.statusCode = 400;
    err.errorCode = 'CHECKOUT_WINDOW_CLOSED';
    err.batch = batch;
    throw err;
  }

  return batch;
}

module.exports = {
  getWibTimeParts,
  parseScheduledDays,
  normalizeDeliveryTime,
  resolveDeliveryBatch,
  getMealOrderAvailability,
  getCheckoutSlotsStatus,
  validateCheckoutWindow,
};
