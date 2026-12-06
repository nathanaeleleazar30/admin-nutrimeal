/**
 * Aturan jam batas checkout menu katering NutriMeal (WIB / UTC+7):
 * - Makan Siang (Pagi/Siang): 00:00 - 12:00 WIB
 * - Makan Malam (Sore/Malam): 13:00 - 18:30 WIB
 */

const LUNCH_START_MIN = 0; // 00:00 WIB
const LUNCH_END_MIN = 12 * 60; // 12:00 WIB
const DINNER_START_MIN = 13 * 60; // 13:00 WIB
const DINNER_END_MIN = 18 * 60 + 30; // 18:30 WIB

function getWibTimeParts(now = new Date()) {
  const wibMillis = now.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(wibMillis);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const minutesOfDay = hour * 60 + minute;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return {
    hour,
    minute,
    minutesOfDay,
    timeLabel: `${hh}:${mm} WIB`,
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

function getCheckoutSlotsStatus(now = new Date()) {
  const { minutesOfDay, timeLabel } = getWibTimeParts(now);
  const lunchOpen = minutesOfDay >= LUNCH_START_MIN && minutesOfDay <= LUNCH_END_MIN;
  const dinnerOpen = minutesOfDay >= DINNER_START_MIN && minutesOfDay <= DINNER_END_MIN;

  return {
    current_time_wib: timeLabel,
    slots: {
      'Pagi/Siang': {
        label: 'Makan Siang',
        is_open: lunchOpen,
        checkout_window: '00:00 - 12:00 WIB',
        delivery_window: '11:30 - 13:00 WIB',
      },
      'Sore/Malam': {
        label: 'Makan Malam',
        is_open: dinnerOpen,
        checkout_window: '13:00 - 18:30 WIB',
        delivery_window: '17:00 - 18:30 WIB',
      },
    },
  };
}

function validateCheckoutWindow({ deliveryBatch, deliverySchedule, items, now = new Date() } = {}) {
  const batch = resolveDeliveryBatch({ deliveryBatch, deliverySchedule, items });
  const { minutesOfDay, timeLabel } = getWibTimeParts(now);

  if (batch === 'Pagi/Siang') {
    if (minutesOfDay < LUNCH_START_MIN || minutesOfDay > LUNCH_END_MIN) {
      const err = new Error(
        `Batas waktu checkout menu Makan Siang adalah pukul 00:00 - 12:00 WIB (saat ini ${timeLabel}).`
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
      `Batas waktu checkout menu Makan Malam adalah pukul 13:00 - 18:30 WIB (saat ini ${timeLabel}).`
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
  resolveDeliveryBatch,
  getCheckoutSlotsStatus,
  validateCheckoutWindow,
};
