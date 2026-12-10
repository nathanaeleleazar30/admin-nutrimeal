const SHIPPING_FEE_IDR = 10000;
const SHIPPING_ORIGIN_LAT = -7.9718; // Fakultas Vokasi Universitas Brawijaya Dieng
const SHIPPING_ORIGIN_LNG = 112.5963;
const SHIPPING_RATE_PER_KM = 2000;
const SHIPPING_MIN_FEE_IDR = 2000;

function calculateHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function computeDynamicShippingFee({ latitude, longitude } = {}) {
  const lat = latitude !== undefined && latitude !== null && latitude !== '' ? Number(latitude) : NaN;
  const lng = longitude !== undefined && longitude !== null && longitude !== '' ? Number(longitude) : NaN;

  const hasValidCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  if (!hasValidCoords) {
    return {
      shippingFee: SHIPPING_FEE_IDR,
      distanceKm: null,
    };
  }

  const distanceKm = calculateHaversineKm(SHIPPING_ORIGIN_LAT, SHIPPING_ORIGIN_LNG, lat, lng);
  const shippingFee = Math.max(SHIPPING_MIN_FEE_IDR, Math.round(distanceKm * SHIPPING_RATE_PER_KM));
  return {
    shippingFee,
    distanceKm: Number(distanceKm.toFixed(2)),
  };
}

module.exports = {
  SHIPPING_FEE_IDR,
  SHIPPING_ORIGIN_LAT,
  SHIPPING_ORIGIN_LNG,
  SHIPPING_RATE_PER_KM,
  SHIPPING_MIN_FEE_IDR,
  calculateHaversineKm,
  computeDynamicShippingFee,
};
